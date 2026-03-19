// ===== Wrekin Turf — Single Page App =====

// Live prices — fetched from API on load, fallback to defaults
const PRICES = {
  turfPrice:    4.50,
  topsoilPrice: 45,
  fertPrice:    18.99,
};

async function initConfig() {
  try {
    const res = await fetch('/api/config');
    if (!res.ok) return;
    const cfg = await res.json();
    if (cfg.turfPrice)    PRICES.turfPrice    = Number(cfg.turfPrice);
    if (cfg.topsoilPrice) PRICES.topsoilPrice = Number(cfg.topsoilPrice);
    if (cfg.fertPrice)    PRICES.fertPrice     = Number(cfg.fertPrice);
    // Update contact details if present in DOM
    if (cfg.phone) {
      document.querySelectorAll('.contact-phone').forEach(el => el.textContent = cfg.phone);
    }
    if (cfg.email) {
      document.querySelectorAll('.contact-email').forEach(el => el.textContent = cfg.email);
    }
    if (cfg.address) {
      document.querySelectorAll('.contact-address').forEach(el => el.textContent = cfg.address);
    }
    if (cfg.hours) {
      document.querySelectorAll('.contact-hours').forEach(el => el.textContent = cfg.hours);
    }
  } catch (_) {
    // Silently fall back to defaults — site still works offline
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initConfig();
  initHeader();
  initMobileNav();
  initUnitToggle();
  initCalculator();
  initAddons();
  initCart();
  initScrollReveal();
  initSmoothScroll();
  initMarquee();
});

// ===== State =====
const cart = {
  items: [],
  add(item) {
    const existing = this.items.find(i => i.id === item.id);
    if (existing) {
      existing.qty += item.qty;
      existing.total = existing.qty * existing.unitPrice;
    } else {
      this.items.push({ ...item, total: item.qty * item.unitPrice });
    }
    this.render();
    openCart();
    showToast(`${item.name} added to cart`);
  },
  remove(id) {
    this.items = this.items.filter(i => i.id !== id);
    this.render();
  },
  getTotal() {
    return this.items.reduce((sum, i) => sum + i.total, 0);
  },
  render() {
    const body = document.getElementById('cartBody');
    const totalEl = document.getElementById('cartTotal');
    const countEl = document.getElementById('cartCount');
    if (!body) return;

    if (this.items.length === 0) {
      body.innerHTML = `
        <div class="cart__empty">
          <span>&#128722;</span>
          <p>Your cart is empty</p>
          <p style="font-size: 0.85rem;">Use the calculator to add turf to your order.</p>
        </div>`;
    } else {
      body.innerHTML = this.items.map(item => `
        <div class="cart-item">
          <div class="cart-item__icon">${item.icon}</div>
          <div class="cart-item__info">
            <div class="cart-item__name">${item.name}</div>
            <div class="cart-item__detail">${item.detail}</div>
          </div>
          <div class="cart-item__price">&pound;${item.total.toFixed(2)}</div>
          <button class="cart-item__remove" onclick="cart.remove('${item.id}')">&times;</button>
        </div>
      `).join('');
    }

    if (totalEl) totalEl.textContent = '£' + this.getTotal().toFixed(2);
    if (countEl) {
      const count = this.items.reduce((s, i) => s + i.qty, 0);
      countEl.textContent = count;
      countEl.style.display = count > 0 ? 'flex' : 'none';
    }
  }
};

// ===== Header =====
function initHeader() {
  const header = document.querySelector('.header');
  const orderBtn = document.querySelector('.nav__order');
  if (!header) return;

  window.addEventListener('scroll', () => {
    const scrolled = window.scrollY > 80;
    header.classList.toggle('header--scrolled', scrolled);
    if (orderBtn) orderBtn.classList.toggle('visible', window.scrollY > window.innerHeight * 0.6);
  }, { passive: true });
}

// ===== Mobile Nav =====
function initMobileNav() {
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.querySelector('.nav');
  if (!toggle || !nav) return;

  toggle.addEventListener('click', () => {
    nav.classList.toggle('active');
    const spans = toggle.querySelectorAll('span');
    const isOpen = nav.classList.contains('active');
    spans[0].style.transform = isOpen ? 'rotate(45deg) translate(5px, 5px)' : '';
    spans[1].style.opacity = isOpen ? '0' : '';
    spans[2].style.transform = isOpen ? 'rotate(-45deg) translate(5px, -5px)' : '';
    document.body.style.overflow = isOpen ? 'hidden' : '';
  });

  nav.querySelectorAll('.nav__link').forEach(link => {
    link.addEventListener('click', () => {
      nav.classList.remove('active');
      document.body.style.overflow = '';
      toggle.querySelectorAll('span').forEach(s => { s.style.transform = ''; s.style.opacity = ''; });
    });
  });
}

// ===== Unit Toggle =====
let currentUnit = 'metres';

function initUnitToggle() {
  document.querySelectorAll('.calc__unit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.calc__unit-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentUnit = btn.dataset.unit;
      // Update labels
      const lengthLabel = document.querySelector('[for="calcLength"]');
      const widthLabel = document.querySelector('[for="calcWidth"]');
      if (lengthLabel) lengthLabel.textContent = currentUnit === 'metres' ? 'Length (m)' : 'Length (ft)';
      if (widthLabel) widthLabel.textContent = currentUnit === 'metres' ? 'Width (m)' : 'Width (ft)';
      updateLivePrice();
    });
  });
}

// ===== Calculator with Live Pricing =====
function initCalculator() {
  const lengthInput = document.getElementById('calcLength');
  const widthInput = document.getElementById('calcWidth');

  [lengthInput, widthInput].forEach(input => {
    if (!input) return;
    input.addEventListener('input', updateLivePrice);
  });

  const addBtn = document.getElementById('calcAddToCart');
  if (addBtn) {
    addBtn.addEventListener('click', addTurfToCart);
  }
}

function getArea() {
  let length = parseFloat(document.getElementById('calcLength')?.value) || 0;
  let width = parseFloat(document.getElementById('calcWidth')?.value) || 0;

  if (currentUnit === 'feet') {
    length *= 0.3048;
    width *= 0.3048;
  }

  return length * width;
}

function updateLivePrice() {
  const area = getArea();
  const rolls = Math.ceil(area * 1.05); // 5% wastage
  const turfTotal = rolls * PRICES.turfPrice;

  // Addons
  const topsoilOn = document.getElementById('addonTopsoil')?.checked;
  const fertOn = document.getElementById('addonFert')?.checked;

  const topsoilQty = topsoilOn ? parseFloat((area * 0.05).toFixed(1)) : 0;
  const topsoilTotal = topsoilQty * PRICES.topsoilPrice;
  const fertQty = fertOn ? Math.ceil((area * 35) / 1000) : 0;
  const fertTotal = fertQty * PRICES.fertPrice;

  const grandTotal = turfTotal + topsoilTotal + fertTotal;

  // Update DOM
  const el = (id) => document.getElementById(id);

  if (el('priceRolls')) el('priceRolls').textContent = area > 0 ? `${rolls} rolls` : '—';
  if (el('priceTurf')) el('priceTurf').textContent = area > 0 ? `£${turfTotal.toFixed(2)}` : '—';
  if (el('priceTopsoil')) el('priceTopsoil').textContent = topsoilOn && area > 0 ? `£${topsoilTotal.toFixed(2)}` : '—';
  if (el('priceFert')) el('priceFert').textContent = fertOn && area > 0 ? `£${fertTotal.toFixed(2)}` : '—';
  if (el('priceTotal')) el('priceTotal').textContent = area > 0 ? `£${grandTotal.toFixed(2)}` : '£0.00';

  const priceBox = document.querySelector('.calc__live-price');
  if (priceBox) priceBox.classList.toggle('has-value', area > 0);

  // Show/hide addon rows
  const topsoilRow = document.getElementById('topsoilRow');
  const fertRow = document.getElementById('fertRow');
  if (topsoilRow) topsoilRow.style.display = topsoilOn && area > 0 ? 'flex' : 'none';
  if (fertRow) fertRow.style.display = fertOn && area > 0 ? 'flex' : 'none';
}

function initAddons() {
  ['addonTopsoil', 'addonFert'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', updateLivePrice);
  });
}

function addTurfToCart() {
  const area = getArea();
  if (area <= 0) {
    showToast('Please enter your lawn dimensions first', 'error');
    return;
  }

  const rolls = Math.ceil(area * 1.05);

  cart.add({
    id: 'turf',
    name: 'Premium Garden Turf',
    detail: `${rolls} rolls (${area.toFixed(1)} m² + 5% wastage)`,
    icon: '&#127793;',
    qty: rolls,
    unitPrice: PRICES.turfPrice
  });

  // Add addons
  const topsoilOn = document.getElementById('addonTopsoil')?.checked;
  const fertOn = document.getElementById('addonFert')?.checked;

  if (topsoilOn) {
    const topsoilQty = parseFloat((area * 0.05).toFixed(1));
    cart.add({
      id: 'topsoil',
      name: 'Premium Screened Topsoil',
      detail: `${topsoilQty} m³`,
      icon: '&#9679;',
      qty: 1,
      unitPrice: topsoilQty * PRICES.topsoilPrice
    });
  }

  if (fertOn) {
    const fertQty = Math.ceil((area * 35) / 1000);
    cart.add({
      id: 'fertilizer',
      name: 'Pre-Turf Fertilizer',
      detail: `${fertQty} x 10kg bags`,
      icon: '&#127807;',
      qty: fertQty,
      unitPrice: PRICES.fertPrice
    });
  }
}

// ===== Cart Drawer =====
function initCart() {
  cart.render();

  document.getElementById('cartClose')?.addEventListener('click', closeCart);
  document.getElementById('cartOverlay')?.addEventListener('click', closeCart);

  document.querySelectorAll('[data-open-cart]').forEach(btn => {
    btn.addEventListener('click', openCart);
  });
}

function openCart() {
  document.getElementById('cartOverlay')?.classList.add('open');
  document.getElementById('cartDrawer')?.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeCart() {
  document.getElementById('cartOverlay')?.classList.remove('open');
  document.getElementById('cartDrawer')?.classList.remove('open');
  document.body.style.overflow = '';
}

// ===== Scroll Reveal =====
function initScrollReveal() {
  const els = document.querySelectorAll('.reveal');
  if (!els.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -60px 0px' });

  els.forEach(el => observer.observe(el));
}

// ===== Smooth Scroll =====
function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', (e) => {
      const id = link.getAttribute('href');
      if (id === '#') return;
      const target = document.querySelector(id);
      if (target) {
        e.preventDefault();
        const offset = 80;
        const top = target.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top, behavior: 'smooth' });
      }
    });
  });
}

// ===== Marquee Duplication =====
function initMarquee() {
  const track = document.querySelector('.marquee__track');
  if (!track) return;
  // Clone children for infinite scroll
  const items = track.innerHTML;
  track.innerHTML = items + items;
}

// ===== Toast Notification =====
function showToast(message, type = 'success') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.style.cssText = `
    position: fixed; bottom: 2rem; left: 50%; transform: translateX(-50%); z-index: 300;
    padding: 0.9rem 1.8rem; border-radius: 60px;
    background: ${type === 'error' ? '#1a1a1a' : 'var(--forest, #0f2b1a)'};
    color: white; font-weight: 600; font-size: 0.9rem;
    box-shadow: 0 12px 40px rgba(0,0,0,0.2);
    animation: toastIn 0.3s ease;
    font-family: var(--font, sans-serif);
  `;
  toast.textContent = message;

  const style = document.createElement('style');
  style.textContent = `
    @keyframes toastIn { from { opacity: 0; transform: translateX(-50%) translateY(20px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }
    @keyframes toastOut { from { opacity: 1; } to { opacity: 0; transform: translateX(-50%) translateY(20px); } }
  `;
  document.head.appendChild(style);
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'toastOut 0.3s ease forwards';
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

// Contact form handler
function handleContact(e) {
  e.preventDefault();
  showToast("Thank you! We'll be in touch within 24 hours.");
  e.target.reset();
}

// ===== Checkout =====
document.addEventListener('DOMContentLoaded', () => {
  const checkoutBtn = document.getElementById('checkoutBtn');
  const checkoutForm = document.getElementById('checkoutForm');
  const checkoutOverlay = document.getElementById('checkoutOverlay');

  if (checkoutBtn) {
    checkoutBtn.addEventListener('click', () => {
      if (!cart.items.length) { showToast('Your cart is empty', 'error'); return; }
      if (checkoutOverlay) checkoutOverlay.style.display = 'flex';
    });
  }

  if (checkoutForm) {
    checkoutForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = checkoutForm.querySelector('button[type="submit"]');
      btn.textContent = 'Submitting…';
      btn.disabled = true;

      try {
        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items:         cart.items,
            total:         cart.getTotal(),
            customerName:  document.getElementById('coName')?.value  || '',
            customerEmail: document.getElementById('coEmail')?.value || '',
            customerPhone: document.getElementById('coPhone')?.value || '',
          }),
        });
        const data = await res.json();
        if (res.ok) {
          if (checkoutOverlay) checkoutOverlay.style.display = 'none';
          closeCart();
          cart.items = [];
          cart.render();
          checkoutForm.reset();
          showToast(`Order submitted! Ref: ${data.orderId}`);
        } else {
          showToast(data.error || 'Failed to submit order. Please call us.', 'error');
        }
      } catch {
        showToast('Network error. Please call 01952 123 456.', 'error');
      } finally {
        btn.textContent = 'Confirm Order →';
        btn.disabled = false;
      }
    });
  }
});
