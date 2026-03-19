// ===== Wrekin Turf Admin Panel =====

const api = {
  async fetch(method, path, body) {
    const opts = {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  },
  get:    (path)        => api.fetch('GET',    path),
  post:   (path, body)  => api.fetch('POST',   path, body),
  put:    (path, body)  => api.fetch('PUT',    path, body),
  delete: (path)        => api.fetch('DELETE', path),
};

// ── Local state ──────────────────────────────────────────────────────────────
let state = {
  config:  {},
  reviews: [],
  orders:  [],
  orderFilter: 'all',
};

// ── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  const { ok } = await api.get('/api/orders');
  if (ok) {
    showDashboard();
    await loadAll();
  } else {
    showLogin();
  }

  document.getElementById('loginForm')?.addEventListener('submit', handleLogin);
  document.getElementById('logoutBtn')?.addEventListener('click', handleLogout);
  document.getElementById('passwordForm')?.addEventListener('submit', handleChangePassword);

  // Sidebar tab navigation
  document.querySelectorAll('.sidebar__link[data-tab]').forEach(link => {
    link.addEventListener('click', (e) => { e.preventDefault(); switchTab(link.dataset.tab); });
  });

  // Order filters
  document.getElementById('orderFilters')?.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.orderFilter = btn.dataset.filter;
      renderOrders();
    });
  });

  // Reviews
  document.getElementById('addReviewBtn')?.addEventListener('click', () => openReviewModal(null));
  document.getElementById('reviewModalClose')?.addEventListener('click', closeReviewModal);
  document.getElementById('reviewCancelBtn')?.addEventListener('click', closeReviewModal);
  document.getElementById('reviewForm')?.addEventListener('submit', handleSaveReview);
  document.getElementById('reviewModal')?.addEventListener('click', (e) => { if (e.target === document.getElementById('reviewModal')) closeReviewModal(); });

  // Order modal
  document.getElementById('orderModalClose')?.addEventListener('click', () => document.getElementById('orderModal')?.classList.remove('open'));
  document.getElementById('orderModal')?.addEventListener('click', (e) => { if (e.target === document.getElementById('orderModal')) e.target.classList.remove('open'); });

  // Set date header
  const d = new Date();
  const el = document.getElementById('overviewDate');
  if (el) el.textContent = d.toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
});

// ── Auth ─────────────────────────────────────────────────────────────────────
async function handleLogin(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  const errEl = document.getElementById('loginError');
  btn.textContent = 'Signing in…';
  btn.disabled = true;
  errEl.hidden = true;

  const { ok } = await api.post('/api/login', {
    username: document.getElementById('loginUser').value,
    password: document.getElementById('loginPass').value,
  });

  if (ok) {
    showDashboard();
    await loadAll();
  } else {
    errEl.hidden = false;
    btn.textContent = 'Sign In';
    btn.disabled = false;
  }
}

async function handleLogout() {
  await api.post('/api/logout');
  showLogin();
  document.getElementById('loginPass').value = '';
  document.getElementById('loginError').hidden = true;
}

function showLogin() {
  document.getElementById('loginScreen').style.display = 'flex';
  document.getElementById('dashboard').hidden = true;
}

function showDashboard() {
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('dashboard').hidden = false;
}

// ── Load Data ─────────────────────────────────────────────────────────────────
async function loadAll() {
  const [configRes, reviewsRes, ordersRes] = await Promise.all([
    api.get('/api/config'),
    api.get('/api/reviews'),
    api.get('/api/orders'),
  ]);
  if (configRes.ok)  { state.config  = configRes.data;  populateConfigForms(); }
  if (reviewsRes.ok) { state.reviews = reviewsRes.data; renderReviews(); }
  if (ordersRes.ok)  { state.orders  = ordersRes.data;  renderOrders(); renderRecentOrders(); renderStats(); }
}

// ── Tab Switching ─────────────────────────────────────────────────────────────
function switchTab(tabName) {
  document.querySelectorAll('.admin-tab').forEach(t => t.hidden = true);
  document.querySelectorAll('.sidebar__link').forEach(l => l.classList.remove('active'));
  const tab  = document.getElementById(`tab-${tabName}`);
  const link = document.querySelector(`.sidebar__link[data-tab="${tabName}"]`);
  if (tab)  tab.hidden = false;
  if (link) link.classList.add('active');
}

// ── Stats ─────────────────────────────────────────────────────────────────────
function renderStats() {
  const { orders, reviews } = state;
  const total    = orders.length;
  const newCount = orders.filter(o => o.status === 'new').length;
  const revenue  = orders.reduce((s, o) => s + (o.total || 0), 0);

  setText('statTotalOrders', total);
  setText('statNewOrders',   newCount);
  setText('statRevenue',     '£' + revenue.toFixed(2));
  setText('statReviews',     reviews.length);

  const badge = document.getElementById('statNewBadge');
  if (badge) badge.hidden = newCount === 0;
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

// ── Config Forms ──────────────────────────────────────────────────────────────
function populateConfigForms() {
  const cfg = state.config;
  // Pricing form
  const pf = document.getElementById('pricingForm');
  if (pf) {
    pf.elements['turfPrice'].value    = cfg.turfPrice    || '';
    pf.elements['topsoilPrice'].value = cfg.topsoilPrice || '';
    pf.elements['fertPrice'].value    = cfg.fertPrice    || '';
  }
  // Content form
  const cf = document.getElementById('contentForm');
  if (cf) {
    cf.elements['heroTitle'].value    = cfg.heroTitle    || '';
    cf.elements['heroSubtitle'].value = cfg.heroSubtitle || '';
    cf.elements['phone'].value        = cfg.phone        || '';
    cf.elements['email'].value        = cfg.email        || '';
    cf.elements['address'].value      = cfg.address      || '';
    cf.elements['hours'].value        = cfg.hours        || '';
  }
}

document.getElementById('pricingForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const body = {
    turfPrice:    parseFloat(f.elements['turfPrice'].value),
    topsoilPrice: parseFloat(f.elements['topsoilPrice'].value),
    fertPrice:    parseFloat(f.elements['fertPrice'].value),
  };
  const { ok } = await api.put('/api/config', body);
  if (ok) { Object.assign(state.config, body); toast('Pricing saved!'); }
  else    toast('Failed to save pricing', 'error');
});

document.getElementById('contentForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const body = {
    heroTitle:    f.elements['heroTitle'].value,
    heroSubtitle: f.elements['heroSubtitle'].value,
    phone:        f.elements['phone'].value,
    email:        f.elements['email'].value,
    address:      f.elements['address'].value,
    hours:        f.elements['hours'].value,
  };
  const { ok } = await api.put('/api/config', body);
  if (ok) { Object.assign(state.config, body); toast('Content saved!'); }
  else    toast('Failed to save content', 'error');
});

// ── Reviews ───────────────────────────────────────────────────────────────────
function renderReviews() {
  const container = document.getElementById('reviewsList');
  if (!container) return;

  if (!state.reviews.length) {
    container.innerHTML = `<div class="empty-state"><span>&#9733;</span><p>No reviews yet. Add one above.</p></div>`;
    return;
  }

  container.innerHTML = state.reviews.map(r => `
    <div class="review-row">
      <div class="review-avatar">${esc(r.avatar || r.name.slice(0,2).toUpperCase())}</div>
      <div class="review-info">
        <div class="review-name">${esc(r.name)} <span class="text-muted">&bull; ${esc(r.location)}</span></div>
        <div class="review-stars">${'★'.repeat(r.rating || 5)}</div>
        <div class="review-text">${esc(r.text)}</div>
      </div>
      <div class="review-actions">
        <label class="toggle" title="${r.visible ? 'Visible' : 'Hidden'}">
          <input type="checkbox" ${r.visible ? 'checked' : ''} onchange="toggleReviewVisibility('${r.id}', this.checked)">
          <span class="toggle__slider"></span>
        </label>
        <button class="btn btn--ghost btn--sm btn--icon" title="Edit" onclick="openReviewModal('${r.id}')">&#9998;</button>
        <button class="btn btn--danger btn--sm btn--icon" title="Delete" onclick="deleteReview('${r.id}')">&#128465;</button>
      </div>
    </div>
  `).join('');
}

function openReviewModal(id) {
  const modal   = document.getElementById('reviewModal');
  const titleEl = document.getElementById('reviewModalTitle');
  const submitEl = document.getElementById('reviewSubmitBtn');
  const form    = document.getElementById('reviewForm');
  form.reset();

  if (id) {
    const r = state.reviews.find(r => r.id === id);
    if (!r) return;
    titleEl.textContent  = 'Edit Review';
    submitEl.textContent = 'Save Changes';
    document.getElementById('reviewId').value       = r.id;
    document.getElementById('reviewName').value     = r.name;
    document.getElementById('reviewLocation').value = r.location || '';
    document.getElementById('reviewAvatar').value   = r.avatar || '';
    document.getElementById('reviewRating').value   = r.rating || 5;
    document.getElementById('reviewText').value     = r.text;
    document.getElementById('reviewDate').value     = r.date || '';
    document.getElementById('reviewVisible').value  = String(r.visible !== false);
  } else {
    titleEl.textContent  = 'Add Review';
    submitEl.textContent = 'Add Review';
    document.getElementById('reviewId').value = '';
    document.getElementById('reviewDate').value = new Date().toISOString().slice(0, 10);
    document.getElementById('reviewVisible').value = 'true';
  }
  modal.classList.add('open');
}

function closeReviewModal() {
  document.getElementById('reviewModal')?.classList.remove('open');
}

async function handleSaveReview(e) {
  e.preventDefault();
  const id   = document.getElementById('reviewId').value;
  const body = {
    name:     document.getElementById('reviewName').value,
    location: document.getElementById('reviewLocation').value,
    avatar:   document.getElementById('reviewAvatar').value,
    rating:   Number(document.getElementById('reviewRating').value),
    text:     document.getElementById('reviewText').value,
    date:     document.getElementById('reviewDate').value,
    visible:  document.getElementById('reviewVisible').value === 'true',
  };
  if (!body.avatar) body.avatar = body.name.slice(0, 2).toUpperCase();

  const { ok } = id
    ? await api.put(`/api/reviews/${id}`, body)
    : await api.post('/api/reviews', body);

  if (ok) {
    closeReviewModal();
    const reviewsRes = await api.get('/api/reviews');
    if (reviewsRes.ok) { state.reviews = reviewsRes.data; renderReviews(); renderStats(); }
    toast(id ? 'Review updated!' : 'Review added!');
  } else {
    toast('Failed to save review', 'error');
  }
}

async function deleteReview(id) {
  if (!confirm('Delete this review? This cannot be undone.')) return;
  const { ok } = await api.delete(`/api/reviews/${id}`);
  if (ok) {
    state.reviews = state.reviews.filter(r => r.id !== id);
    renderReviews(); renderStats();
    toast('Review deleted');
  } else {
    toast('Failed to delete review', 'error');
  }
}

async function toggleReviewVisibility(id, visible) {
  const { ok } = await api.put(`/api/reviews/${id}`, { visible });
  if (ok) {
    const r = state.reviews.find(r => r.id === id);
    if (r) r.visible = visible;
    toast(visible ? 'Review now visible' : 'Review hidden');
  } else {
    toast('Failed to update review', 'error');
    // Revert toggle
    renderReviews();
  }
}

// ── Orders ────────────────────────────────────────────────────────────────────
function renderOrders() {
  const container = document.getElementById('ordersList');
  if (!container) return;

  const filtered = state.orderFilter === 'all'
    ? state.orders
    : state.orders.filter(o => o.status === state.orderFilter);

  if (!filtered.length) {
    container.innerHTML = `<div class="empty-state"><span>&#128230;</span><p>No orders ${state.orderFilter !== 'all' ? `with status "${state.orderFilter}"` : 'yet'}.</p></div>`;
    return;
  }

  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Order ID</th>
          <th>Date</th>
          <th>Customer</th>
          <th>Items</th>
          <th>Total</th>
          <th>Status</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${filtered.map(o => `
          <tr>
            <td><span class="text-muted" style="font-size:0.78rem;">${o.id}</span></td>
            <td class="text-muted">${formatDate(o.timestamp)}</td>
            <td><span class="fw-700">${esc(o.customerName || 'N/A')}</span><br><span class="text-muted" style="font-size:0.78rem;">${esc(o.customerEmail || '')}</span></td>
            <td>${o.items?.length || 0} item${(o.items?.length || 0) !== 1 ? 's' : ''}</td>
            <td class="fw-700">£${(o.total || 0).toFixed(2)}</td>
            <td><span class="badge badge--${o.status}">${o.status}</span></td>
            <td>
              <div class="flex-gap">
                <button class="btn btn--ghost btn--sm" onclick="openOrderModal('${o.id}')">View</button>
                <select class="form-field" style="padding:0.35rem 0.6rem; border-radius:6px; font-size:0.78rem; border:2px solid var(--gray-200);" onchange="updateOrderStatus('${o.id}', this.value)">
                  <option value="new"       ${o.status==='new'       ?'selected':''}>New</option>
                  <option value="confirmed" ${o.status==='confirmed' ?'selected':''}>Confirmed</option>
                  <option value="delivered" ${o.status==='delivered' ?'selected':''}>Delivered</option>
                  <option value="cancelled" ${o.status==='cancelled' ?'selected':''}>Cancelled</option>
                </select>
              </div>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>`;
}

function renderRecentOrders() {
  const container = document.getElementById('recentOrdersTable');
  if (!container) return;
  const recent = state.orders.slice(0, 5);

  if (!recent.length) {
    container.innerHTML = `<div class="empty-state"><span>&#128230;</span><p>No orders yet. Orders placed via the website will appear here.</p></div>`;
    return;
  }

  container.innerHTML = `
    <table>
      <thead><tr><th>Date</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead>
      <tbody>
        ${recent.map(o => `
          <tr>
            <td class="text-muted">${formatDate(o.timestamp)}</td>
            <td>${esc(o.customerName || 'N/A')}</td>
            <td class="fw-700">£${(o.total || 0).toFixed(2)}</td>
            <td><span class="badge badge--${o.status}">${o.status}</span></td>
          </tr>
        `).join('')}
      </tbody>
    </table>`;
}

function openOrderModal(id) {
  const order = state.orders.find(o => o.id === id);
  if (!order) return;

  const body = document.getElementById('orderModalBody');
  body.innerHTML = `
    <div class="form-grid form-grid--single" style="gap: 0.5rem; margin-bottom: 1.5rem;">
      <div class="flex-between">
        <span class="text-muted">Order ID</span>
        <span class="fw-700" style="font-size:0.82rem;">${order.id}</span>
      </div>
      <div class="flex-between">
        <span class="text-muted">Date</span>
        <span>${formatDate(order.timestamp)}</span>
      </div>
      <div class="flex-between">
        <span class="text-muted">Status</span>
        <span class="badge badge--${order.status}">${order.status}</span>
      </div>
      <div class="flex-between">
        <span class="text-muted">Customer</span>
        <span>${esc(order.customerName || 'N/A')}</span>
      </div>
      <div class="flex-between">
        <span class="text-muted">Email</span>
        <span>${esc(order.customerEmail || 'N/A')}</span>
      </div>
      <div class="flex-between">
        <span class="text-muted">Phone</span>
        <span>${esc(order.customerPhone || 'N/A')}</span>
      </div>
    </div>
    <h4 style="margin-bottom: 0.75rem;">Order Items</h4>
    <table>
      <thead><tr><th>Item</th><th>Qty</th><th>Unit Price</th><th>Subtotal</th></tr></thead>
      <tbody>
        ${(order.items || []).map(item => `
          <tr>
            <td>${esc(item.name)}</td>
            <td>${item.qty}</td>
            <td>£${(item.unitPrice || 0).toFixed(2)}</td>
            <td class="fw-700">£${(item.total || 0).toFixed(2)}</td>
          </tr>
        `).join('')}
        <tr>
          <td colspan="3" style="text-align:right; font-weight:700;">Total</td>
          <td class="fw-700" style="color: var(--forest);">£${(order.total || 0).toFixed(2)}</td>
        </tr>
      </tbody>
    </table>`;

  document.getElementById('orderModal')?.classList.add('open');
}

async function updateOrderStatus(id, status) {
  const { ok } = await api.put(`/api/orders/${id}`, { status });
  if (ok) {
    const o = state.orders.find(o => o.id === id);
    if (o) o.status = status;
    renderOrders(); renderRecentOrders(); renderStats();
    toast(`Order marked as ${status}`);
  } else {
    toast('Failed to update order', 'error');
  }
}

// ── Password Change ────────────────────────────────────────────────────────────
async function handleChangePassword(e) {
  e.preventDefault();
  const curr    = document.getElementById('currentPass').value;
  const newP    = document.getElementById('newPass').value;
  const confirm = document.getElementById('confirmPass').value;

  if (newP !== confirm) {
    toast('New passwords do not match', 'error'); return;
  }
  if (newP.length < 8) {
    toast('Password must be at least 8 characters', 'error'); return;
  }

  const { ok, data } = await api.post('/api/change-password', {
    currentPassword: curr,
    newPassword: newP,
  });

  if (ok) {
    e.target.reset();
    toast('Password changed successfully!');
  } else {
    toast(data.error || 'Failed to change password', 'error');
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;');
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' });
  } catch { return iso; }
}

function toast(message, type = 'success') {
  document.querySelector('.admin-toast')?.remove();
  const el = document.createElement('div');
  el.className = `admin-toast admin-toast--${type}`;
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => {
    el.style.transition = '0.3s ease';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 300);
  }, 2500);
}
