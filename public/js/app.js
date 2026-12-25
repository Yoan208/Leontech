// ================= ESTADO =================
const state = {
  token: localStorage.getItem('token') || null,
  user: null,
  guestName: localStorage.getItem('guestName') || null,
  products: [],
  sales: [],
  users: [],
  purchases: [],
  cart: [],
  currentView: 'dashboard',
  editingProduct: null,
  editingUser: null,
  selectedProducts: new Set(),
  coupon: null,
  _loadedProducts: false,
  _loadedSales: false,
  _loadedPurchases: false
};

// ================= UTILS =================
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const fmt = (n) => {
  if (window.LT && window.LT.money) return window.LT.money(n);
  return '$' + (+n || 0).toFixed(2);
};
const API = (path, opts = {}) => {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  return fetch('/api' + path, { ...opts, headers }).then(async r => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Error en la solicitud');
    return data;
  });
};

function normalizeText(s) {
  return (s || '').toString().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function toast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  const cont = $('#toastContainer');
  if (!cont) return;
  cont.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(40px)'; setTimeout(() => el.remove(), 300); }, 3200);
}
window.toast = toast;

function showModal(html) {
  $('#modalContent').innerHTML = html;
  $('#modal').classList.remove('hidden');
}
function closeModal() {
  $('#modal').classList.add('hidden');
  $('#modalContent').innerHTML = '';
  state.editingProduct = null;
  state.editingUser = null;
}
window.showModal = showModal;
window.closeModal = closeModal;

// ================= FOTO BAJO DEMANDA =================
const photoCache = new Map();

function categoryImage(cat) {
  const map = {
    Cover: { bg: '#1b2540', fg: '#337bff', icon: '📱', label: 'Cover' },
    Pantallas: { bg: '#121a30', fg: '#8ec2ff', icon: '🖥️', label: 'Pantalla' },
    Micas: { bg: '#1b2540', fg: '#599fff', icon: '🛡️', label: 'Mica' },
    Accesorios: { bg: '#19368f', fg: '#bcdaff', icon: '🔌', label: 'Accesorio' },
    Baterias: { bg: '#1447e1', fg: '#eef6ff', icon: '🔋', label: 'Batería' }
  };
  const c = map[cat] || { bg: '#1b2540', fg: '#8ec2ff', icon: '📦', label: 'Producto' };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c.bg}"/><stop offset="100%" stop-color="#0a0f1e"/>
    </linearGradient></defs>
    <rect width="300" height="200" fill="url(#g)"/>
    <circle cx="150" cy="90" r="46" fill="${c.fg}" opacity="0.12"/>
    <text x="150" y="105" font-size="52" text-anchor="middle">${c.icon}</text>
    <text x="150" y="165" font-size="16" fill="${c.fg}" text-anchor="middle" font-family="Inter,sans-serif" font-weight="600">${c.label}</text>
  </svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

function productImage(p) {
  if (!p) return categoryImage('');
  if (p.foto) return p.foto;
  if (p.tieneFoto) {
    if (photoCache.has(p.id)) return photoCache.get(p.id);
    fetch('/api/product/' + p.id + '/photo', { headers: authHeaders() })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (d && d.foto) {
          photoCache.set(p.id, d.foto);
          document.querySelectorAll(`img[data-pid="${p.id}"]`).forEach(img => { img.src = d.foto; });
        }
      })
      .catch(() => {});
  }
  return categoryImage(p.categoria);
}

function authHeaders() {
  return state.token ? { Authorization: 'Bearer ' + state.token } : {};
}

// ================= COMPRESIÓN DE FOTO =================
function compressImage(file, maxWidth = 600, quality = 0.55) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    if (!file.type.startsWith('image/')) return reject(new Error('El archivo no es una imagen'));
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error('No se pudo leer la imagen'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Error al leer el archivo'));
    reader.readAsDataURL(file);
  });
}

// ================= NAVEGACIÓN ENTRE VISTAS =================
function showLanding() {
  $('#landingView').classList.remove('hidden');
  $('#userPortalView').classList.add('hidden');
  $('#appView').classList.add('hidden');
  loadFeatured();
}
function showUserPortal() {
  $('#landingView').classList.add('hidden');
  $('#userPortalView').classList.remove('hidden');
  $('#appView').classList.add('hidden');
  $('#portalName').textContent = state.guestName || 'Cliente';
  renderUserCatalog();
  window.LT_TRACK && window.LT_TRACK.activity('enter_portal', state.guestName || '');
}
function showApp() {
  $('#landingView').classList.add('hidden');
  $('#userPortalView').classList.add('hidden');
  $('#appView').classList.remove('hidden');
  $('#userName').textContent = state.user.nombre;
  $('#userRole').textContent = state.user.rol;
  $('#userInitial').textContent = state.user.nombre[0].toUpperCase();
  $$('.admin-only').forEach(el => el.classList.toggle('hidden', state.user.rol !== 'Administrador'));
}
window.showLanding = showLanding;
window.showUserPortal = showUserPortal;
window.showApp = showApp;

// ================= LANDING: GRID + CARRUSEL =================
async function loadFeatured() {
  const grid = $('#featuredGrid');
  const carousel = $('#featuredCarousel');
  if (!grid && !carousel) return;

  let products = [];
  try {
    const res = await fetch('/api/catalog');
    products = res.ok ? await res.json() : [];
  } catch { products = []; }

  if (grid) {
    const featured = products.slice(0, 6);
    grid.innerHTML = featured.length === 0
      ? '<p class="text-slate-500 text-sm col-span-full">Aún no hay productos disponibles.</p>'
      : featured.map(p => `
        <div class="card !p-2 hover:border-brand-500/30 transition">
          <img src="${productImage(p)}" data-pid="${p.id}" alt="${p.nombre}" class="w-full h-24 object-cover rounded-lg mb-2">
          <div class="text-xs font-semibold truncate">${p.nombre}</div>
          <div class="text-sm font-bold text-brand-300">${fmt(p.precio)}</div>
        </div>`).join('');
    grid.dataset.loaded = '1';
  }

  if (carousel) {
    const shuffled = [...products].sort(() => Math.random() - 0.5).slice(0, 12);
    carousel.innerHTML = shuffled.length === 0
      ? '<p class="text-slate-500 text-sm">Aún no hay productos para mostrar.</p>'
      : shuffled.map(p => `
        <div class="snap-start shrink-0 w-56 md:w-64 card !p-3 hover:border-brand-500/40 transition-transform duration-300 hover:-translate-y-1">
          <div class="relative overflow-hidden rounded-lg mb-2">
            <img src="${productImage(p)}" data-pid="${p.id}" alt="${p.nombre}" class="w-full h-32 object-cover transition-transform duration-500 hover:scale-110">
            <span class="absolute top-1.5 right-1.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/80 text-white font-medium">${p.stock} u.</span>
          </div>
          <div class="font-semibold text-xs leading-tight truncate" title="${p.nombre}">${p.nombre}</div>
          <div class="text-[10px] text-slate-400">${p.sku}</div>
          <div class="flex items-end justify-between mt-1.5">
            <div class="text-base font-bold text-brand-300">${fmt(p.precio)}</div>
            <button class="text-[11px] px-2 py-1 rounded bg-brand-500/20 text-brand-300 hover:bg-brand-500/30" onclick="document.getElementById('guestNameInput').focus();document.getElementById('guestNameInput').scrollIntoView({behavior:'smooth',block:'center'})">Ver</button>
          </div>
        </div>
      `).join('');
  }
}

// ===== CARRUSEL: flechas =====
(function () {
  const attach = () => {
    const wrap = document.getElementById('featuredCarousel');
    const prev = document.getElementById('carouselPrev');
    const next = document.getElementById('carouselNext');
    if (!wrap || !prev || !next || prev.dataset.bound === '1') return;
    prev.dataset.bound = '1';
    next.dataset.bound = '1';
    const scrollAmount = () => Math.min(wrap.clientWidth * 0.8, 600);
    prev.addEventListener('click', () => wrap.scrollBy({ left: -scrollAmount(), behavior: 'smooth' }));
    next.addEventListener('click', () => wrap.scrollBy({ left: scrollAmount(), behavior: 'smooth' }));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach);
  else attach();
})();

// ================= ENTRAR AL PORTAL =================
const enterForm = $('#enterPortalForm');
if (enterForm) enterForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#guestNameInput').value.trim();
  if (!name) return;
  state.guestName = name;
  localStorage.setItem('guestName', name);
  try {
    const res = await fetch('/api/catalog');
    state.products = res.ok ? await res.json() : [];
  } catch { state.products = []; }
  showUserPortal();
});

const viewAllBtn = $('#viewAllBtn');
if (viewAllBtn) viewAllBtn.addEventListener('click', () => {
  const inp = $('#guestNameInput');
  if (inp) { inp.focus(); inp.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
});

const exitPortalBtn = $('#exitPortalBtn');
if (exitPortalBtn) exitPortalBtn.addEventListener('click', () => {
  state.guestName = null;
  localStorage.removeItem('guestName');
  state.products = [];
  showLanding();
});

// ================= PORTAL DE USUARIO (BÚSQUEDA FLEXIBLE) =================
let catalogSearchTimer = null;

function renderUserCatalog(listOverride = null) {
  const qRaw = ($('#portalSearch').value || '').trim();
  const cat = $('#portalCat').value;

  let filtered;
  if (listOverride) {
    filtered = listOverride;
  } else {
    const q = normalizeText(qRaw);
    const tokens = q.split(' ').filter(Boolean);
    filtered = state.products.filter(p => {
      if (cat && p.categoria !== cat) return false;
      if (!tokens.length) return true;
      const hay = normalizeText([p.nombre, p.sku, p.categoria, p.caja].join(' '));
      return tokens.every(t => hay.includes(t));
    });
  }

  const groups = {};
  filtered.forEach(p => {
    if (!groups[p.categoria]) groups[p.categoria] = [];
    groups[p.categoria].push(p);
  });

  const order = ['Cover', 'Pantallas', 'Micas', 'Accesorios', 'Baterias'];
  const sortedCats = Object.keys(groups).sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  if (sortedCats.length === 0) {
    $('#portalContent').innerHTML = '<div class="card text-center text-slate-400 py-12">No encontramos productos con ese filtro. Prueba con otra búsqueda.</div>';
    return;
  }

  $('#portalContent').innerHTML = sortedCats.map(catName => {
    const items = groups[catName].sort((a, b) => a.nombre.localeCompare(b.nombre));
    return `
      <div>
        <div class="flex items-center gap-2 mb-3">
          <h2 class="text-xl font-bold">${catName}</h2>
          <span class="text-xs px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-300">${items.length} productos</span>
        </div>
        <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          ${items.map(p => `
            <div class="card !p-2 hover:border-brand-500/30 transition group">
              <div class="relative overflow-hidden rounded-lg mb-2">
                <img src="${productImage(p)}" data-pid="${p.id}" alt="${p.nombre}" class="w-full h-32 object-cover group-hover:scale-105 transition-transform duration-300">
                ${p.stock > 0
                  ? `<span class="absolute top-1.5 right-1.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/80 text-white font-medium">${p.stock} u.</span>`
                  : `<span class="absolute top-1.5 right-1.5 text-[10px] px-1.5 py-0.5 rounded bg-red-500/80 text-white font-medium">Agotado</span>`}
              </div>
              <div class="font-semibold text-xs leading-tight truncate" title="${p.nombre}">${p.nombre}</div>
              <div class="text-[10px] text-slate-400">${p.sku}${p.caja ? ' · Caja ' + p.caja : ''}</div>
              <div class="flex items-end justify-between mt-1.5">
                <div class="text-base font-bold text-brand-300">${fmt(p.precio)}</div>
                <div class="text-[10px] text-slate-500">Precio</div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');

  if (!filtered.some(p => p.stock > 0)) {
    $('#portalContent').innerHTML = '<div class="card text-center text-slate-400 py-12">Por ahora no hay productos disponibles. Vuelve pronto.</div>';
  }
}

async function searchCatalogServer(q) {
  try {
    const res = await fetch('/api/catalog/search?q=' + encodeURIComponent(q));
    const data = res.ok ? await res.json() : [];
    renderUserCatalog(data);
  } catch {
    renderUserCatalog();
  }
}

const portalSearch = $('#portalSearch');
if (portalSearch) portalSearch.addEventListener('input', () => {
  clearTimeout(catalogSearchTimer);
  catalogSearchTimer = setTimeout(() => {
    const q = portalSearch.value.trim();
    if (q.length >= 2) {
      window.LT_TRACK && window.LT_TRACK.activity('search', q);
      searchCatalogServer(q);
    } else renderUserCatalog();
  }, 220);
});
const portalCat = $('#portalCat');
if (portalCat) portalCat.addEventListener('change', () => {
  const q = ($('#portalSearch').value || '').trim();
  if (q.length >= 2) searchCatalogServer(q);
  else renderUserCatalog();
});

// ================= MODAL ADMIN =================
const openAdminModalBtn = $('#openAdminModalBtn');
if (openAdminModalBtn) openAdminModalBtn.addEventListener('click', () => {
  $('#adminModal').classList.remove('hidden');
  $('#adminError').classList.add('hidden');
  $('#adminUser').value = '';
  $('#adminPass').value = '';
  setTimeout(() => $('#adminUser').focus(), 50);
});
const closeAdminModalBtn = $('#closeAdminModalBtn');
if (closeAdminModalBtn) closeAdminModalBtn.addEventListener('click', () => $('#adminModal').classList.add('hidden'));
const adminModal = $('#adminModal');
if (adminModal) adminModal.addEventListener('click', (e) => { if (e.target.id === 'adminModal') $('#adminModal').classList.add('hidden'); });

const adminLoginForm = $('#adminLoginForm');
if (adminLoginForm) adminLoginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#adminError').classList.add('hidden');
  try {
    const data = await API('/login', {
      method: 'POST',
      body: JSON.stringify({ usuario: $('#adminUser').value.trim(), password: $('#adminPass').value })
    });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('token', data.token);
    $('#adminModal').classList.add('hidden');
    await initApp();
  } catch (err) {
    $('#adminError').textContent = err.message;
    $('#adminError').classList.remove('hidden');
  }
});

const logoutBtn = $('#logoutBtn');
if (logoutBtn) logoutBtn.addEventListener('click', () => {
  localStorage.removeItem('token');
  state.token = null;
  state.user = null;
  showLanding();
});

// ================= INICIO ADMIN (NO BLOQUEANTE) =================
async function initApp() {
  if (!state.token) return showLanding();
  try {
    state.user = await API('/me');
    showApp();
    renderAll();
    updateNetworkInfo();
    navigateTo('dashboard');

    const t0 = performance.now();
    await Promise.all([loadProducts(), loadSales(), loadPurchases()]);
    if (state.user.rol === 'Administrador') await loadUsers();
    console.log('⏱️ Datos cargados en', Math.round(performance.now() - t0), 'ms');

    renderAll();
  } catch {
    localStorage.removeItem('token');
    state.token = null;
    showLanding();
  }
}
window.initApp = initApp;

async function updateNetworkInfo() {
  try {
    const net = await fetch('/api/network').then(r => r.json());
    if (net.ips.length) $('#netInfo').textContent = `🌐 ${net.ips[0]}:${net.port}`;
  } catch {}
}

// ================= NAVEGACIÓN ADMIN =================
$$('#navMenu [data-view]').forEach(btn => {
  btn.addEventListener('click', () => navigateTo(btn.dataset.view));
});
const menuBtn = $('#menuBtn');
if (menuBtn) menuBtn.addEventListener('click', () => $('#sidebar').classList.toggle('open'));

function navigateTo(view) {
  state.currentView = view;
  $$('.view').forEach(v => v.classList.toggle('hidden', v.dataset.section !== view));
  $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  const titles = { dashboard: 'Panel Principal', pos: 'Punto de venta', inventory: 'Inventario', sales: 'Historial de ventas', users: 'Usuarios', purchases: 'Compras por pieza', finance: 'Finanzas', security: 'Seguridad', social: 'Sociales' };
  $('#pageTitle').textContent = titles[view] || 'Panel';
  $('#sidebar').classList.remove('open');
  if (view === 'dashboard') renderDashboard();
  if (view === 'pos') renderPOS();
  if (view === 'inventory') renderInventory();
  if (view === 'sales') renderSales();
  if (view === 'users') renderUsers();
  if (view === 'purchases') renderPurchases();
  if (view === 'finance') window.initFinance && window.initFinance();
  if (view === 'security') { window.initSecurity && window.initSecurity(); }
  if (view === 'social') { window.initAdminPanel && window.initAdminPanel(); }
}
window.navigateTo = navigateTo;

// ================= DATA =================
async function loadProducts() {
  state.products = await API('/products');
  state._loadedProducts = true;
}
async function loadSales() {
  state.sales = await API('/sales?limit=500');
  state._loadedSales = true;
}
async function loadUsers() { state.users = await API('/users'); }
async function loadPurchases() {
  state.purchases = await API('/purchases');
  state._loadedPurchases = true;
}

function renderAll() {
  if (state.currentView === 'dashboard') renderDashboard();
  if (state.currentView === 'pos') renderPOS();
  if (state.currentView === 'inventory') renderInventory();
  if (state.currentView === 'sales') renderSales();
  if (state.currentView === 'users') renderUsers();
  if (state.currentView === 'purchases') renderPurchases();
}

// ================= DASHBOARD =================
function renderDashboard() {
  const totalProducts = state.products.length;
  const totalStock = state.products.reduce((s, p) => s + p.stock, 0);
  const totalSales = state.sales.reduce((s, v) => s + v.total, 0);
  const totalProfit = state.sales.reduce((s, v) => s + v.ganancia, 0);
  const lowStock = state.products.filter(p => p.stock > 0 && p.stock <= p.stockMin);
  const outStock = state.products.filter(p => p.stock === 0);

  const grid = $('#statsGrid');
  if (grid) grid.innerHTML = `
    <div class="stat-card"><div class="stat-value">${totalProducts}</div><div class="stat-label">Productos</div></div>
    <div class="stat-card"><div class="stat-value">${totalStock}</div><div class="stat-label">Unidades en stock</div></div>
    <div class="stat-card"><div class="stat-value text-brand-300">${fmt(totalSales)}</div><div class="stat-label">Ingresos totales</div></div>
    <div class="stat-card"><div class="stat-value text-emerald-400">${fmt(totalProfit)}</div><div class="stat-label">Ganancia neta</div></div>
  `;

  const lowList = $('#lowStockList');
  if (lowList) {
    if (!state._loadedProducts) {
      lowList.innerHTML = '<p class="text-slate-500 text-sm">Cargando…</p>';
    } else {
      lowList.innerHTML = (lowStock.length + outStock.length) === 0
        ? '<p class="text-slate-400 text-sm">Todo el inventario está en buen nivel ✅</p>'
        : [...outStock.map(p => ({ ...p, out: true })), ...lowStock].slice(0, 8).map(p => `
          <div class="flex items-center justify-between p-2 rounded-lg bg-white/5">
            <div><div class="text-sm font-medium">${p.nombre}</div><div class="text-xs text-slate-400">${p.sku}</div></div>
            <span class="text-xs px-2 py-1 rounded ${p.out ? 'bg-red-500/20 text-red-300' : 'bg-yellow-500/20 text-yellow-300'}">${p.out ? 'Sin stock' : p.stock + ' u.'}</span>
          </div>`).join('');
    }
  }

  const recent = [...state.sales].sort((a, b) => b.id - a.id).slice(0, 5);
  const recentEl = $('#recentSales');
  if (recentEl) {
    if (!state._loadedSales) {
      recentEl.innerHTML = '<p class="text-slate-500 text-sm">Cargando…</p>';
    } else {
      recentEl.innerHTML = recent.length === 0
        ? '<p class="text-slate-400 text-sm">Aún no hay ventas registradas</p>'
        : recent.map(v => `
          <div class="flex items-center justify-between p-2 rounded-lg bg-white/5">
            <div><div class="text-sm font-medium">Venta #${v.id}</div><div class="text-xs text-slate-400">${new Date(v.fecha).toLocaleString('es')}</div></div>
            <div class="text-right"><div class="text-sm font-bold text-brand-300">${fmt(v.total)}</div><div class="text-xs text-emerald-400">+${fmt(v.ganancia)}</div></div>
          </div>`).join('');
    }
  }
}

// ================= POS =================
function renderPOS() {
  renderPosProducts();
  renderCart();
}

function renderPosProducts() {
  const q = normalizeText($('#posSearch').value || '');
  const tokens = q.split(' ').filter(Boolean);
  const cat = $('#posCat').value;
  const list = state.products.filter(p => {
    if (cat && p.categoria !== cat) return false;
    if (!tokens.length) return true;
    const hay = normalizeText([p.nombre, p.sku, p.categoria, p.caja].join(' '));
    return tokens.every(t => hay.includes(t));
  });
  $('#posProducts').innerHTML = list.length === 0
    ? '<p class="text-slate-400 text-sm p-4">No hay productos que coincidan</p>'
    : list.map(p => `
      <div class="product-card ${p.stock === 0 ? 'disabled' : ''}" onclick="addToCart('${p.id}')">
        <div class="flex justify-between items-start gap-2">
          <div class="min-w-0">
            <div class="text-sm font-medium truncate">${p.nombre}</div>
            <div class="text-xs text-slate-400">${p.sku} · ${p.categoria}${p.caja ? ' · Caja ' + p.caja : ''}</div>
          </div>
          <div class="text-right shrink-0">
            <div class="text-sm font-bold text-brand-300">${fmt(p.precio)}</div>
            <div class="text-xs ${p.stock === 0 ? 'text-red-400' : p.stock <= p.stockMin ? 'text-yellow-400' : 'text-slate-400'}">${p.stock} u.</div>
          </div>
        </div>
      </div>`).join('');
}
const posSearch = $('#posSearch');
if (posSearch) posSearch.addEventListener('input', renderPosProducts);
const posCat = $('#posCat');
if (posCat) posCat.addEventListener('change', renderPosProducts);

window.addToCart = (id) => {
  const p = state.products.find(x => x.id === id);
  if (!p || p.stock === 0) return;
  const item = state.cart.find(c => c.productId === id);
  if (item) {
    if (item.qty >= p.stock) return toast('Stock insuficiente', 'error');
    item.qty++;
  } else {
    state.cart.push({ productId: id, qty: 1 });
  }
  renderCart();
};

function renderCart() {
  if (state.cart.length === 0) {
    $('#cartItems').innerHTML = '<p class="text-slate-500 text-sm text-center py-6">Carrito vacío</p>';
  } else {
    $('#cartItems').innerHTML = state.cart.map(c => {
      const p = state.products.find(x => x.id === c.productId);
      return `<div class="flex items-center gap-2 p-2 rounded-lg bg-white/5">
        <div class="flex-1 min-w-0">
          <div class="text-sm font-medium truncate">${p.nombre}</div>
          <div class="text-xs text-slate-400">${fmt(p.precio)} × ${c.qty}</div>
        </div>
        <button class="w-7 h-7 rounded bg-white/10 hover:bg-white/20 text-sm" onclick="changeQty('${c.productId}',-1)">−</button>
        <span class="text-sm w-6 text-center">${c.qty}</span>
        <button class="w-7 h-7 rounded bg-white/10 hover:bg-white/20 text-sm" onclick="changeQty('${c.productId}',1)">+</button>
        <button class="w-7 h-7 rounded bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs" onclick="removeFromCart('${c.productId}')">✕</button>
      </div>`;
    }).join('');
  }
  let total = 0, cost = 0;
  state.cart.forEach(c => {
    const p = state.products.find(x => x.id === c.productId);
    total += p.precio * c.qty;
    cost += p.costo * c.qty;
  });
  const desc = state.coupon
    ? (state.coupon.type === 'percent' ? total * (state.coupon.value / 100) : Math.min(state.coupon.value, total))
    : 0;
  $('#cartTotal').textContent = fmt(total - desc);
  $('#cartCost').textContent = fmt(cost);
  $('#cartProfit').textContent = fmt((total - desc) - cost);
}
window.renderCart = renderCart;

window.changeQty = (id, delta) => {
  const c = state.cart.find(x => x.productId === id);
  if (!c) return;
  const p = state.products.find(x => x.id === id);
  const newQty = c.qty + delta;
  if (newQty <= 0) return window.removeFromCart(id);
  if (newQty > p.stock) return toast('Stock insuficiente', 'error');
  c.qty = newQty;
  renderCart();
};
window.removeFromCart = (id) => {
  state.cart = state.cart.filter(c => c.productId !== id);
  renderCart();
};

// ===== Cupones =====
const couponBtn = $('#couponBtn');
if (couponBtn) couponBtn.addEventListener('click', async () => {
  const input = $('#couponInput');
  const code = input?.value?.trim();
  if (!code) return toast('Escribe un cupón', 'error');
  try {
    const data = await API('/coupons/validate', { method: 'POST', body: JSON.stringify({ code }) });
    state.coupon = data.coupon;
    renderCart();
    toast(`Cupón aplicado: ${data.coupon.code}`, 'success');
  } catch (err) {
    state.coupon = null;
    renderCart();
    toast(err.message, 'error');
  }
});

// ===== Checkout =====
const checkoutBtn = $('#checkoutBtn');
if (checkoutBtn) checkoutBtn.addEventListener('click', async () => {
  if (state.cart.length === 0) return toast('El carrito está vacío', 'error');
  try {
    const sale = await API('/sales', {
      method: 'POST',
      body: JSON.stringify({ items: state.cart, coupon: state.coupon?.code })
    });
    state.cart = [];
    state.coupon = null;
    const couponInput = $('#couponInput');
    if (couponInput) couponInput.value = '';
    await Promise.all([loadProducts(), loadSales()]);
    renderCart();
    renderPosProducts();
    toast(`Venta #${sale.id} registrada · Ganancia: ${fmt(sale.ganancia)}`, 'success');
    showTicket(sale);
  } catch (err) {
    toast(err.message, 'error');
  }
});

function showTicket(sale) {
  showModal(`
    <div class="text-center mb-4">
      <div class="text-3xl mb-2">✅</div>
      <h3 class="text-xl font-bold">Venta #${sale.id} completada</h3>
      <p class="text-sm text-slate-400">${new Date(sale.fecha).toLocaleString('es')} · ${sale.vendedor}</p>
    </div>
    <div class="space-y-2 mb-4 max-h-60 overflow-y-auto">
      ${sale.items.map(it => `
        <div class="flex justify-between text-sm p-2 bg-white/5 rounded">
          <div><div class="font-medium">${it.nombre}</div><div class="text-xs text-slate-400">${it.qty} × ${fmt(it.precio)}</div></div>
          <div class="text-right"><div class="font-semibold">${fmt(it.subtotal)}</div><div class="text-xs text-emerald-400">+${fmt(it.ganancia)}</div></div>
        </div>
      `).join('')}
    </div>
    <div class="border-t border-white/10 pt-3 space-y-1.5 text-sm">
      ${sale.descuento ? `<div class="flex justify-between"><span class="text-slate-400">Descuento (${sale.coupon?.code || ''})</span><span class="text-yellow-400">-${fmt(sale.descuento)}</span></div>` : ''}
      <div class="flex justify-between"><span class="text-slate-400">Total</span><span class="font-bold text-lg">${fmt(sale.total)}</span></div>
      <div class="flex justify-between"><span class="text-slate-400">Costo</span><span>${fmt(sale.costoTotal)}</span></div>
      <div class="flex justify-between"><span class="text-slate-400">Ganancia</span><span class="text-emerald-400 font-semibold">${fmt(sale.ganancia)}</span></div>
    </div>
    <button onclick="closeModal()" class="btn-primary w-full mt-4">Cerrar</button>
  `);
}

// ================= INVENTARIO (SIN UBICACIÓN) =================
function renderInventory() {
  if (!state._loadedProducts) {
    $('#invTable').innerHTML = '<tr><td colspan="10" class="text-center text-slate-500 py-6">Cargando inventario…</td></tr>';
    return;
  }
  const q = normalizeText($('#invSearch').value || '');
  const tokens = q.split(' ').filter(Boolean);
  const cat = $('#invCat').value;
  const stk = $('#invStock').value;
  const list = state.products.filter(p => {
    if (cat && p.categoria !== cat) return false;
    if (stk === 'low' && !(p.stock > 0 && p.stock <= p.stockMin)) return false;
    if (stk === 'out' && p.stock !== 0) return false;
    if (!tokens.length) return true;
    const hay = normalizeText([p.nombre, p.sku, p.categoria, p.caja].join(' '));
    return tokens.every(t => hay.includes(t));
  });
  $('#invTable').innerHTML = list.length === 0
    ? '<tr><td colspan="10" class="text-center text-slate-400 py-6">Sin resultados</td></tr>'
    : list.map(p => `
      <tr class="border-b border-white/5 hover:bg-white/5">
        <td class="py-2 px-2">
          <input type="checkbox" class="inv-check accent-brand-500" data-id="${p.id}" ${state.selectedProducts.has(p.id) ? 'checked' : ''}>
        </td>
        <td class="py-2 px-2">
          <img src="${productImage(p)}" data-pid="${p.id}" alt="" class="w-10 h-10 rounded object-cover border border-white/10">
        </td>
        <td class="py-2 px-2 font-mono text-xs text-slate-400">${p.sku}</td>
        <td class="py-2 px-2">${p.nombre}</td>
        <td class="py-2 px-2"><span class="text-xs px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-300">${p.categoria}</span></td>
        <td class="py-2 px-2 text-right">${fmt(p.costo)}</td>
        <td class="py-2 px-2 text-right font-medium">${fmt(p.precio)}</td>
        <td class="py-2 px-2 text-right ${p.stock === 0 ? 'text-red-400' : p.stock <= p.stockMin ? 'text-yellow-400' : ''}">${p.stock}</td>
        <td class="py-2 px-2 text-right text-xs">${p.caja || '—'}</td>
        <td class="py-2 px-2 text-right admin-only ${state.user.rol !== 'Administrador' ? 'hidden' : ''}">
          <button class="text-brand-400 hover:text-brand-300 text-xs mr-2" onclick="editProduct('${p.id}')">Editar</button>
          <button class="text-red-400 hover:text-red-300 text-xs" onclick="deleteProduct('${p.id}')">Eliminar</button>
        </td>
      </tr>`).join('');

  $$('.inv-check').forEach(cb => {
    cb.addEventListener('change', () => {
      if (cb.checked) state.selectedProducts.add(cb.dataset.id);
      else state.selectedProducts.delete(cb.dataset.id);
      updateBulkBar();
    });
  });
  const all = $('#invSelectAll');
  if (all) all.checked = list.length > 0 && list.every(p => state.selectedProducts.has(p.id));
  updateBulkBar();
}
const invSearch = $('#invSearch');
if (invSearch) invSearch.addEventListener('input', renderInventory);
const invCat = $('#invCat');
if (invCat) invCat.addEventListener('change', renderInventory);
const invStock = $('#invStock');
if (invStock) invStock.addEventListener('change', renderInventory);

const addProductBtn = $('#addProductBtn');
if (addProductBtn) addProductBtn.addEventListener('click', () => productModal());
window.editProduct = (id) => {
  const prod = state.products.find(p => p.id === id);
  if (!prod) return toast('Producto no encontrado', 'error');
  state.editingProduct = { ...prod };
  productModal(state.editingProduct);
};
window.deleteProduct = async (id) => {
  if (!confirm('¿Eliminar este producto?')) return;
  try {
    await API('/products/' + id, { method: 'DELETE' });
    await loadProducts();
    renderInventory();
    toast('Producto eliminado', 'success');
  } catch (err) { toast(err.message, 'error'); }
};

// ===== Barra de selección múltiple =====
function updateBulkBar() {
  const n = state.selectedProducts.size;
  const bar = $('#bulkBar');
  if (!bar) return;
  bar.classList.toggle('hidden', n === 0);
  const c = $('#bulkCount'); if (c) c.textContent = `${n} seleccionado(s)`;
}

document.addEventListener('change', (e) => {
  if (e.target && e.target.id === 'invSelectAll') {
    const checked = e.target.checked;
    $$('.inv-check').forEach(cb => {
      cb.checked = checked;
      if (checked) state.selectedProducts.add(cb.dataset.id);
      else state.selectedProducts.delete(cb.dataset.id);
    });
    updateBulkBar();
  }
});

document.addEventListener('click', (e) => {
  if (e.target && e.target.id === 'bulkClear') {
    state.selectedProducts.clear();
    $$('.inv-check').forEach(cb => cb.checked = false);
    const all = $('#invSelectAll'); if (all) all.checked = false;
    updateBulkBar();
  }
  if (e.target && e.target.id === 'bulkApplyPhoto') {
    (async () => {
      const file = $('#bulkPhotoInput').files[0];
      if (!file) return toast('Selecciona una foto', 'error');
      if (state.selectedProducts.size === 0) return toast('Selecciona al menos un producto', 'error');
      try {
        const foto = await compressImage(file);
        const ids = [...state.selectedProducts];
        const r = await API('/products/bulk-photo', { method: 'POST', body: JSON.stringify({ ids, foto }) });
        await loadProducts();
        state.selectedProducts.clear();
        renderInventory();
        toast(`Foto aplicada a ${r.modified} producto(s)`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    })();
  }
  if (e.target && e.target.id === 'bulkRemovePhoto') {
    (async () => {
      if (state.selectedProducts.size === 0) return toast('Selecciona al menos un producto', 'error');
      if (!confirm('¿Quitar la foto a los productos seleccionados?')) return;
      try {
        const ids = [...state.selectedProducts];
        const r = await API('/products/bulk-photo', { method: 'POST', body: JSON.stringify({ ids, foto: '' }) });
        await loadProducts();
        state.selectedProducts.clear();
        renderInventory();
        toast(`Foto quitada a ${r.modified} producto(s)`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    })();
  }
});

// ===== FORMULARIO DE PRODUCTO (SIN UBICACIÓN, SIN BRYAN) =====
function productModal(p = null) {
  const isEdit = !!p;

  if (isEdit) {
    const prod = { ...p };
    showModal(`
      <h3 class="text-lg font-bold mb-4">Editar producto: ${prod.nombre}</h3>
      <form id="editProductForm" class="space-y-3">
        <div class="flex items-center gap-3">
          <img id="editFotoPreview" src="${productImage(prod)}" data-pid="${prod.id}" alt="" class="w-16 h-16 rounded-lg object-cover border border-white/10">
          <div class="flex-1">
            <label class="text-xs text-slate-400 mb-1 block">Foto (opcional, se comprime sola)</label>
            <input id="editFotoInput" type="file" accept="image/*" class="input text-xs">
            <label class="flex items-center gap-2 mt-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input type="checkbox" id="applyPhotoToCat" class="accent-brand-500">
              Aplicar esta foto a <b>todos</b> los de la categoría <span class="text-brand-300">${prod.categoria}</span>
            </label>
          </div>
        </div>
        <div>
          <label class="text-xs text-slate-400 mb-1 block">Categoría</label>
          <select name="categoria" class="input">
            ${['Cover','Pantallas','Micas','Accesorios','Baterias'].map(c => `<option ${prod.categoria===c?'selected':''}>${c}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="text-xs text-slate-400 mb-1 block">Nombre / modelo</label>
          <input name="nombre" value="${prod.nombre}" class="input" required>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">SKU</label>
            <input name="sku" value="${prod.sku}" class="input" required>
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Stock</label>
            <input name="stock" type="number" min="0" step="1" value="${prod.stock}" class="input">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Precio venta</label>
            <input name="precio" type="number" min="0" step="0.01" value="${prod.precio}" class="input">
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Costo</label>
            <input name="costo" type="number" min="0" step="0.01" value="${prod.costo}" class="input">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">N° de caja</label>
            <input name="caja" value="${prod.caja || ''}" class="input" placeholder="Ej: C-01">
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Stock mínimo</label>
            <input name="stockMin" type="number" min="0" step="1" value="${prod.stockMin}" class="input">
          </div>
        </div>
        <div class="flex gap-2 pt-2">
          <button type="button" onclick="closeModal()" class="btn-secondary flex-1">Cancelar</button>
          <button type="submit" class="btn-primary flex-1">Guardar cambios</button>
        </div>
      </form>
    `);

    let nuevaFoto = prod.foto || '';
    $('#editFotoInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        nuevaFoto = await compressImage(file);
        $('#editFotoPreview').src = nuevaFoto;
        toast('Foto comprimida lista para guardar', 'info');
      } catch (err) { toast(err.message, 'error'); }
    });

    $('#editProductForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const data = {
        categoria: fd.get('categoria'),
        nombre: fd.get('nombre'),
        sku: fd.get('sku'),
        stock: +fd.get('stock') || 0,
        precio: +fd.get('precio') || 0,
        costo: +fd.get('costo') || 0,
        caja: fd.get('caja') || '',
        stockMin: +fd.get('stockMin') || 0,
        foto: nuevaFoto
      };
      try {
        const applyToCat = $('#applyPhotoToCat')?.checked;
        if (applyToCat && nuevaFoto) {
          const r = await API('/products/bulk-photo', {
            method: 'POST',
            body: JSON.stringify({ categoria: data.categoria, foto: nuevaFoto })
          });
          toast(`Foto aplicada a ${r.modified} producto(s) de ${data.categoria}`, 'success');
        }
        await API('/products/' + prod.id, { method: 'PUT', body: JSON.stringify(data) });
        photoCache.delete(prod.id);
        await loadProducts();
        renderInventory();
        closeModal();
        toast('Producto actualizado correctamente', 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
    return;
  }

  const CLASIF_COVER = [
    { value: 'Sencillo', label: 'Sencillo' },
    { value: 'Robotico', label: 'Robótico' },
    { value: 'Transparente', label: 'Transparente' }
  ];

  showModal(`
    <h3 class="text-lg font-bold mb-4">Agregar producto</h3>
    <form id="productForm" class="space-y-3">
      <div class="flex items-center gap-3">
        <img id="newFotoPreview" src="${categoryImage('Cover')}" alt="" class="w-16 h-16 rounded-lg object-cover border border-white/10">
        <div class="flex-1">
          <label class="text-xs text-slate-400 mb-1 block">Foto (opcional, se comprime sola)</label>
          <input id="newFotoInput" type="file" accept="image/*" class="input text-xs">
          <label class="flex items-center gap-2 mt-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input type="checkbox" id="applyNewPhotoToCat" class="accent-brand-500">
            Aplicar esta foto a <b>todos</b> los de la categoría elegida
          </label>
        </div>
      </div>

      <div>
        <label class="text-xs text-slate-400 mb-1 block">Categoría</label>
        <select name="categoria" id="fCategoria" class="input">
          ${['Cover','Pantallas','Micas','Accesorios','Baterias'].map(c => `<option>${c}</option>`).join('')}
        </select>
      </div>

      <div class="relative">
        <label class="text-xs text-slate-400 mb-1 block">Modelo (escribe o elige uno existente)</label>
        <div class="flex gap-2">
          <input id="fModelo" type="text" placeholder="Ej: iPhone 14, A53..." class="input flex-1" autocomplete="off" list="modelList">
          <button type="button" id="clearModelBtn" class="btn-secondary px-3" title="Limpiar modelo">✕</button>
        </div>
        <datalist id="modelList"></datalist>
        <p class="text-[10px] text-slate-500 mt-1">Puedes escribir un modelo nuevo o seleccionar uno de la lista. No queda fijo.</p>
      </div>

      <div id="coverWrap">
        <label class="text-xs text-slate-400 mb-1 block">Clasificaciones</label>
        <div id="rowsWrap" class="space-y-2"></div>
        <button type="button" id="addRowBtn" class="btn-secondary text-xs mt-2">+ Añadir clasificación</button>
      </div>

      <div id="nonCoverWrap" class="hidden space-y-2">
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Precio de compra</label>
            <input id="fCosto" type="number" min="0" step="0.01" value="0" class="input">
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Precio de venta</label>
            <input id="fPrecio" type="number" min="0" step="0.01" value="0" class="input">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">N° de caja</label>
            <input id="fCaja" type="text" placeholder="Ej: C-01" class="input">
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Cantidad</label>
            <input id="fQty" type="number" min="0" step="1" value="1" class="input">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Stock mínimo</label>
            <input id="fStockMin" type="number" min="0" step="1" value="2" class="input">
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">SKU / código (opcional)</label>
            <input id="fSku" type="text" placeholder="Auto si vacío" class="input">
          </div>
        </div>
      </div>

      <div id="dupWarning" class="hidden p-2 rounded-lg bg-yellow-500/15 border border-yellow-500/30 text-yellow-300 text-xs"></div>

      <div class="flex gap-2 pt-2">
        <button type="button" onclick="closeModal()" class="btn-secondary flex-1">Cancelar</button>
        <button type="submit" class="btn-primary flex-1">Guardar</button>
      </div>
    </form>
  `);

  const catSel = $('#fCategoria');
  const modeloInput = $('#fModelo');
  const modelList = $('#modelList');
  const rowsWrap = $('#rowsWrap');
  const coverWrap = $('#coverWrap');
  const nonCoverWrap = $('#nonCoverWrap');
  const dupWarn = $('#dupWarning');
  const fotoInput = $('#newFotoInput');
  const fotoPreview = $('#newFotoPreview');
  let nuevaFoto = '';

  fotoInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      nuevaFoto = await compressImage(file);
      fotoPreview.src = nuevaFoto;
      toast('Foto comprimida lista para guardar', 'info');
    } catch (err) { toast(err.message, 'error'); }
  });

  function updatePreview() {
    if (!nuevaFoto) fotoPreview.src = categoryImage(catSel.value);
  }
  updatePreview();

  $('#clearModelBtn').addEventListener('click', () => {
    modeloInput.value = '';
    modeloInput.focus();
    checkDup();
  });

  function normalize(s) {
    return (s || '').toString().toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ').trim();
  }
  function cleanModelo(s) {
    return (s || '').toString().trim().replace(/\s+/g, ' ');
  }
  function baseModelName(modelo) {
    return modelo.replace(/\s+(Sencillo|Transparente|Rob[oó]tico)$/i, '').trim();
  }
  function buildSku(cat, modelo, clasif) {
    const clean = normalize(modelo).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (cat === 'Cover') {
      const sufijo = clasif ? clasif.replace(/\s+/g, '').toUpperCase() : '';
      return `COV-${clean.toUpperCase()}${sufijo ? '-' + sufijo : ''}`;
    }
    const prefix = { Pantallas: 'PAN', Micas: 'MIC', Accesorios: 'ACC', Baterias: 'BAT' }[cat] || 'GEN';
    return `${prefix}-${clean.toUpperCase()}`;
  }
  function modelName(cat, modelo, clasif) {
    if (cat === 'Cover') return clasif ? `Cover ${modelo} ${clasif}` : `Cover ${modelo}`;
    if (cat === 'Pantallas') return `Pantalla - ${modelo}`;
    return modelo;
  }

  function refreshSuggestions() {
    const cat = catSel.value;
    let names = [];
    if (cat === 'Cover') {
      const covers = state.products.filter(p => p.categoria === 'Cover');
      names = covers.map(p => baseModelName(p.nombre.replace(/^Cover\s+/i, '')));
    } else if (cat === 'Pantallas') {
      const covers = state.products.filter(p => p.categoria === 'Cover');
      const bases = covers.map(p => baseModelName(p.nombre.replace(/^Cover\s+/i, '')));
      const pantallas = state.products.filter(p => p.categoria === 'Pantallas');
      const pantBases = pantallas.map(p => p.nombre.replace(/^Pantalla\s*-\s*/i, '').trim());
      names = [...bases, ...pantBases];
    } else {
      const list = state.products.filter(p => p.categoria === cat);
      names = list.map(p => p.nombre);
    }
    modelList.innerHTML = [...new Set(names)].sort().map(n => `<option value="${n.replace(/"/g, '&quot;')}">`).join('');
  }
  refreshSuggestions();

  catSel.addEventListener('change', () => {
    const isCover = catSel.value === 'Cover';
    coverWrap.classList.toggle('hidden', !isCover);
    nonCoverWrap.classList.toggle('hidden', isCover);
    refreshSuggestions();
    updatePreview();
    rowsWrap.innerHTML = '';
    if (isCover) addRow();
    checkDup();
  });

  function addRow() {
    const row = document.createElement('div');
    row.className = 'grid grid-cols-12 gap-2 items-end clasif-row';
    row.innerHTML = `
      <div class="col-span-5">
        <label class="text-xs text-slate-400 mb-1 block">Clasificación</label>
        <select class="input clasif-sel">
          ${CLASIF_COVER.map(c => `<option value="${c.value}">${c.label}</option>`).join('')}
        </select>
      </div>
      <div class="col-span-3">
        <label class="text-xs text-slate-400 mb-1 block">Cantidad</label>
        <input type="number" min="0" step="1" value="1" class="input clasif-qty">
      </div>
      <div class="col-span-3">
        <label class="text-xs text-slate-400 mb-1 block">Precio venta</label>
        <input type="number" min="0" step="0.01" value="4000" class="input clasif-precio">
      </div>
      <div class="col-span-1">
        <button type="button" class="w-full h-[38px] rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 text-sm remove-row">✕</button>
      </div>
    `;
    rowsWrap.appendChild(row);
    row.querySelector('.remove-row').addEventListener('click', () => {
      if (rowsWrap.children.length > 1) row.remove();
    });
    checkDup();
  }

  $('#addRowBtn').addEventListener('click', () => addRow());
  addRow();

  function checkDup() {
    if (catSel.value !== 'Cover') { dupWarn.classList.add('hidden'); return; }
    const modelo = cleanModelo(modeloInput.value);
    if (!modelo) { dupWarn.classList.add('hidden'); return; }
    const rows = $$('.clasif-row', rowsWrap);
    const existingMsgs = [];
    for (const row of rows) {
      const clasif = row.querySelector('.clasif-sel').value;
      const sku = buildSku('Cover', modelo, clasif);
      const found = state.products.find(p => p.sku === sku);
      if (found) existingMsgs.push(`${clasif} (stock ${found.stock})`);
    }
    if (existingMsgs.length) {
      dupWarn.classList.remove('hidden');
      dupWarn.innerHTML = `⚠️ Ya existen: ${existingMsgs.join(', ')}. Se sumará la cantidad.`;
    } else {
      dupWarn.classList.add('hidden');
    }
  }
  modeloInput.addEventListener('input', checkDup);
  rowsWrap.addEventListener('change', checkDup);
  rowsWrap.addEventListener('input', checkDup);

  $('#productForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const cat = catSel.value;
    const modeloRaw = cleanModelo(modeloInput.value);
    if (!modeloRaw) return toast('Ingresa el modelo', 'error');

    if (cat === 'Cover') {
      const rows = $$('.clasif-row', rowsWrap);
      const items = [];
      for (const row of rows) {
        const clasif = row.querySelector('.clasif-sel').value;
        const qty = +row.querySelector('.clasif-qty').value || 0;
        const precio = +row.querySelector('.clasif-precio').value || 0;
        if (qty <= 0) continue;
        items.push({
          sku: buildSku('Cover', modeloRaw, clasif),
          nombre: modelName('Cover', modeloRaw, clasif),
          categoria: 'Cover',
          costo: 0,
          precio: precio || 4000,
          stock: qty,
          stockMin: 2,
          foto: nuevaFoto
        });
      }
      if (!items.length) return toast('Agrega al menos una clasificación con cantidad', 'error');
      try {
        const res = await API('/products/upsert-batch', { method: 'POST', body: JSON.stringify({ items }) });
        const merged = res.results.filter(r => r.merged).length;
        const created = res.results.length - merged;
        await loadProducts();
        renderInventory();
        closeModal();
        toast(`${created} nuevo(s), ${merged} suma(n) de stock`, 'success');
        if ($('#applyNewPhotoToCat')?.checked && nuevaFoto) {
          const r2 = await API('/products/bulk-photo', { method: 'POST', body: JSON.stringify({ categoria: 'Cover', foto: nuevaFoto }) });
          toast(`Foto aplicada a ${r2.modified} Cover(s)`, 'success');
        }
      } catch (err) { toast(err.message, 'error'); }
    } else {
      const costo = +$('#fCosto').value || 0;
      const precio = +$('#fPrecio').value || 0;
      const caja = $('#fCaja').value.trim();
      const qty = +$('#fQty').value || 0;
      const stockMin = +$('#fStockMin').value || 2;
      let sku = $('#fSku').value.trim();
      if (!sku) sku = buildSku(cat, modeloRaw, null);
      const nombre = modelName(cat, modeloRaw, null);
      const payload = {
        sku, nombre, categoria: cat,
        costo, precio, stock: qty, stockMin,
        caja, foto: nuevaFoto
      };
      try {
        const res = await API('/products/upsert', { method: 'POST', body: JSON.stringify(payload) });
        await loadProducts();
        renderInventory();
        closeModal();
        if (res.merged) toast(`Stock sumado: ${res.product.nombre} → ${res.product.stock} u.`, 'success');
        else toast('Producto agregado', 'success');
        if ($('#applyNewPhotoToCat')?.checked && nuevaFoto) {
          const r2 = await API('/products/bulk-photo', { method: 'POST', body: JSON.stringify({ categoria: cat, foto: nuevaFoto }) });
          toast(`Foto aplicada a ${r2.modified} producto(s) de ${cat}`, 'success');
        }
      } catch (err) { toast(err.message, 'error'); }
    }
  });
}

// ===== Import/Export =====
const importBtn = $('#importBtn');
if (importBtn) importBtn.addEventListener('click', async () => {
  const file = $('#importFile').files[0];
  if (!file) return toast('Selecciona un archivo', 'error');
  const mode = $('#importMode').value;
  const text = await file.text();
  let items = [];
  try {
    if (file.name.endsWith('.json')) {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) items = parsed;
      else items = parsed.products || parsed.productos || parsed.items || parsed.data || [];
    } else {
      const lines = text.split(/\r?\n/).filter(l => l.trim());
      if (lines.length < 2) throw new Error('CSV vacío');
      const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
      for (let i = 1; i < lines.length; i++) {
        const vals = lines[i].split(',').map(v => v.trim());
        const obj = {};
        headers.forEach((h, idx) => obj[h] = vals[idx]);
        if (obj.sku && obj.nombre) {
          items.push({
            sku: obj.sku, nombre: obj.nombre, categoria: obj.categoria || obj.category || 'Accesorios',
            costo: +obj.costo || +obj.cost || 0, precio: +obj.precio || +obj.price || 0,
            stock: +obj.stock || +obj.cantidad || 0, stockMin: +obj.stockmin || +obj.stock_min || 0,
            caja: obj.caja || '', foto: obj.foto || ''
          });
        }
      }
    }
  } catch (err) { return toast('Error al leer archivo: ' + err.message, 'error'); }
  if (!items.length) return toast('No se encontraron productos válidos', 'error');
  try {
    const res = await API('/products/import', { method: 'POST', body: JSON.stringify({ items, mode }) });
    await loadProducts();
    renderInventory();
    toast(`Importado: ${res.added} nuevos, ${res.updated} actualizados`, 'success');
  } catch (err) { toast(err.message, 'error'); }
});

function downloadFile(content, name, type = 'text/plain') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

const exportJson = $('#exportJson');
if (exportJson) exportJson.addEventListener('click', () => {
  downloadFile(JSON.stringify({ products: state.products }, null, 2), 'inventario.json', 'application/json');
});
const exportCsv = $('#exportCsv');
if (exportCsv) exportCsv.addEventListener('click', () => {
  const headers = ['sku','nombre','categoria','costo','precio','stock','stockMin','caja','foto'];
  const rows = state.products.map(p => headers.map(h => `"${p[h] ?? ''}"`).join(','));
  downloadFile([headers.join(','), ...rows].join('\n'), 'inventario.csv', 'text/csv');
});
const downloadTemplate = $('#downloadTemplate');
if (downloadTemplate) downloadTemplate.addEventListener('click', () => {
  const csv = 'sku,nombre,categoria,costo,precio,stock,stockMin,caja,foto\nCOV-100,Cover iPhone 14 Silicona,Cover,2.5,8,20,5,C-01,\nPAN-100,Pantalla Samsung A53,Pantallas,30,65,5,2,C-02,';
  downloadFile(csv, 'plantilla_productos.csv', 'text/csv');
});

// ================= VENTAS =================
function renderSales() {
  if (!state._loadedSales) {
    $('#salesStats').innerHTML = '';
    $('#salesTable').innerHTML = '<tr><td colspan="6" class="text-center text-slate-500 py-6">Cargando ventas…</td></tr>';
    return;
  }
  const total = state.sales.reduce((s, v) => s + v.total, 0);
  const profit = state.sales.reduce((s, v) => s + v.ganancia, 0);
  const units = state.sales.reduce((s, v) => s + v.items.reduce((a, i) => a + i.qty, 0), 0);
  $('#salesStats').innerHTML = `
    <div class="stat-card"><div class="stat-value text-brand-300">${fmt(total)}</div><div class="stat-label">Ingresos</div></div>
    <div class="stat-card"><div class="stat-value text-emerald-400">${fmt(profit)}</div><div class="stat-label">Ganancia</div></div>
    <div class="stat-card"><div class="stat-value">${units}</div><div class="stat-label">Unidades vendidas</div></div>
  `;
  const sorted = [...state.sales].sort((a, b) => b.id - a.id);
  $('#salesTable').innerHTML = sorted.length === 0
    ? '<tr><td colspan="6" class="text-center text-slate-400 py-6">Sin ventas registradas</td></tr>'
    : sorted.map(v => `
      <tr class="border-b border-white/5 hover:bg-white/5">
        <td class="py-2 px-2 font-mono text-xs">#${v.id}</td>
        <td class="py-2 px-2 text-xs">${new Date(v.fecha).toLocaleString('es')}</td>
        <td class="py-2 px-2">${v.vendedor}</td>
        <td class="py-2 px-2 text-right font-medium">${fmt(v.total)}</td>
        <td class="py-2 px-2 text-right text-emerald-400">+${fmt(v.ganancia)}</td>
        <td class="py-2 px-2 text-right admin-only ${state.user.rol !== 'Administrador' ? 'hidden' : ''}">
          <button class="text-red-400 hover:text-red-300 text-xs" onclick="deleteSale(${v.id})">Anular</button>
        </td>
      </tr>`).join('');
}

window.deleteSale = async (id) => {
  const restore = confirm('¿Restaurar stock al anular la venta?\nAceptar = sí restaurar · Cancelar = no restaurar');
  if (!confirm('¿Anular esta venta permanentemente?')) return;
  try {
    await API(`/sales/${id}?restore=${restore}`, { method: 'DELETE' });
    await Promise.all([loadProducts(), loadSales()]);
    renderSales();
    toast('Venta anulada', 'success');
  } catch (err) { toast(err.message, 'error'); }
};

// ================= COMPRAS POR PIEZA =================
function renderPurchases() {
  if (!state._loadedPurchases) {
    $('#purchasesSummary').innerHTML = '';
    $('#purchasesTable').innerHTML = '<tr><td colspan="6" class="text-center text-slate-500 py-6">Cargando compras…</td></tr>';
    return;
  }
  const totalCosto = state.purchases.reduce((s, p) => s + p.costo, 0);
  const vendidas = state.purchases.filter(p => p.fechaVenta).length;
  const pendientes = state.purchases.length - vendidas;

  $('#purchasesSummary').innerHTML = `
    <div class="stat-card"><div class="stat-value text-brand-300">${fmt(totalCosto)}</div><div class="stat-label">Costo total</div></div>
    <div class="stat-card"><div class="stat-value text-emerald-400">${vendidas}</div><div class="stat-label">Vendidas</div></div>
    <div class="stat-card"><div class="stat-value text-yellow-400">${pendientes}</div><div class="stat-label">Pendientes</div></div>
  `;

  $('#purchasesTable').innerHTML = state.purchases.length === 0
    ? '<tr><td colspan="6" class="text-center text-slate-400 py-6">Sin compras registradas</td></tr>'
    : state.purchases.map(p => `
      <tr class="border-b border-white/5 hover:bg-white/5">
        <td class="py-2 px-2 font-mono text-xs">#${p.id}</td>
        <td class="py-2 px-2">${p.modelo}</td>
        <td class="py-2 px-2 text-right">${fmt(p.costo)}</td>
        <td class="py-2 px-2 text-xs">${p.fechaCompra || '—'}</td>
        <td class="py-2 px-2 text-xs">${p.fechaVenta ? `<span class="text-emerald-400">${p.fechaVenta}</span>` : '<span class="text-yellow-400">Pendiente</span>'}</td>
        <td class="py-2 px-2 text-right">
          <button class="text-brand-400 hover:text-brand-300 text-xs mr-2" onclick="editPurchase(${p.id})">Editar</button>
          <button class="text-red-400 hover:text-red-300 text-xs" onclick="deletePurchase(${p.id})">Eliminar</button>
        </td>
      </tr>`).join('');
}

const addPurchaseBtn = $('#addPurchaseBtn');
if (addPurchaseBtn) addPurchaseBtn.addEventListener('click', () => purchaseModal());

window.editPurchase = (id) => {
  const p = state.purchases.find(x => x.id === id);
  purchaseModal(p);
};

window.deletePurchase = async (id) => {
  if (!confirm('¿Eliminar este registro de compra?')) return;
  try {
    await API('/purchases/' + id, { method: 'DELETE' });
    await loadPurchases();
    renderPurchases();
    toast('Compra eliminada', 'success');
  } catch (err) { toast(err.message, 'error'); }
};

function purchaseModal(p = null) {
  const isEdit = !!p;
  p = p || { modelo: '', costo: 0, fechaCompra: new Date().toISOString().slice(0, 10), fechaVenta: '' };
  showModal(`
    <h3 class="text-lg font-bold mb-4">${isEdit ? 'Editar' : 'Registrar'} compra por pieza</h3>
    <form id="purchaseForm" class="space-y-3">
      <div>
        <label class="text-xs text-slate-400 mb-1 block">Modelo</label>
        <input name="modelo" value="${p.modelo}" required class="input" placeholder="Ej: 9A, NOTE 8, RM 9...">
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="text-xs text-slate-400 mb-1 block">Costo</label>
          <input name="costo" type="number" min="0" step="0.01" value="${p.costo}" class="input">
        </div>
        <div>
          <label class="text-xs text-slate-400 mb-1 block">Fecha compra</label>
          <input name="fechaCompra" type="date" value="${p.fechaCompra || ''}" class="input">
        </div>
      </div>
      <div>
        <label class="text-xs text-slate-400 mb-1 block">Fecha venta (opcional)</label>
        <input name="fechaVenta" type="date" value="${p.fechaVenta || ''}" class="input">
      </div>
      <div class="flex gap-2 pt-2">
        <button type="button" onclick="closeModal()" class="btn-secondary flex-1">Cancelar</button>
        <button type="submit" class="btn-primary flex-1">${isEdit ? 'Guardar' : 'Registrar'}</button>
      </div>
    </form>
  `);
  $('#purchaseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    try {
      if (isEdit) await API('/purchases/' + p.id, { method: 'PUT', body: JSON.stringify(data) });
      else await API('/purchases', { method: 'POST', body: JSON.stringify(data) });
      await loadPurchases();
      renderPurchases();
      closeModal();
      toast(isEdit ? 'Compra actualizada' : 'Compra registrada', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });
}

// ================= USUARIOS =================
function renderUsers() {
  $('#usersTable').innerHTML = state.users.length === 0
    ? '<tr><td colspan="4" class="text-center text-slate-400 py-6">Sin usuarios</td></tr>'
    : state.users.map(u => `
      <tr class="border-b border-white/5 hover:bg-white/5">
        <td class="py-2 px-2">${u.nombre}</td>
        <td class="py-2 px-2 font-mono text-xs">${u.usuario}</td>
        <td class="py-2 px-2"><span class="text-xs px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-300">${u.rol}</span></td>
        <td class="py-2 px-2 text-right">
          ${u.usuario !== 'bryan' ? `
            <button class="text-brand-400 hover:text-brand-300 text-xs mr-2" onclick="editUser('${u.id}')">Editar</button>
            <button class="text-red-400 hover:text-red-300 text-xs" onclick="deleteUser('${u.id}')">Eliminar</button>
          ` : '<span class="text-xs text-slate-500">Principal</span>'}
        </td>
      </tr>`).join('');
}

const addUserBtn = $('#addUserBtn');
if (addUserBtn) addUserBtn.addEventListener('click', () => userModal());
window.editUser = (id) => {
  state.editingUser = state.users.find(u => u.id === id);
  userModal(state.editingUser);
};
window.deleteUser = async (id) => {
  if (!confirm('¿Eliminar este usuario?')) return;
  try {
    await API('/users/' + id, { method: 'DELETE' });
    await loadUsers();
    renderUsers();
    toast('Usuario eliminado', 'success');
  } catch (err) { toast(err.message, 'error'); }
};

function userModal(u = null) {
  const isEdit = !!u;
  u = u || { nombre: '', usuario: '', rol: 'Técnico' };
  showModal(`
    <h3 class="text-lg font-bold mb-4">${isEdit ? 'Editar' : 'Nuevo'} usuario</h3>
    <form id="userForm" class="space-y-3">
      <div><label class="text-xs text-slate-400 mb-1 block">Nombre</label><input name="nombre" value="${u.nombre}" required class="input"></div>
      <div><label class="text-xs text-slate-400 mb-1 block">Usuario</label><input name="usuario" value="${u.usuario}" required class="input" ${isEdit ? 'readonly' : ''}></div>
      <div><label class="text-xs text-slate-400 mb-1 block">Contraseña ${isEdit ? '(dejar vacío para no cambiar)' : ''}</label><input name="password" type="password" ${isEdit ? '' : 'required'} class="input"></div>
      <div><label class="text-xs text-slate-400 mb-1 block">Rol</label>
        <select name="rol" class="input">
          ${['Administrador','Técnico','Vendedor'].map(r => `<option ${u.rol===r?'selected':''}>${r}</option>`).join('')}
        </select>
      </div>
      <div class="flex gap-2 pt-2">
        <button type="button" onclick="closeModal()" class="btn-secondary flex-1">Cancelar</button>
        <button type="submit" class="btn-primary flex-1">${isEdit ? 'Guardar' : 'Crear'}</button>
      </div>
    </form>
  `);
  $('#userForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    if (isEdit && !data.password) delete data.password;
    try {
      if (isEdit) await API('/users/' + u.id, { method: 'PUT', body: JSON.stringify(data) });
      else await API('/users', { method: 'POST', body: JSON.stringify(data) });
      await loadUsers();
      renderUsers();
      closeModal();
      toast(isEdit ? 'Usuario actualizado' : 'Usuario creado', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });
}

// ================= RESET / LIMPIEZA =================
const resetBtn = $('#resetBtn');
if (resetBtn) resetBtn.addEventListener('click', async () => {
  if (!confirm('⚠️ Se borrarán TODOS los productos, ventas y compras.\nLos usuarios se conservan.\n\n¿Continuar?')) return;
  if (!confirm('Esta acción NO se puede deshacer. ¿Seguro?')) return;
  try {
    await API('/reset', { method: 'POST' });
    await Promise.all([loadProducts(), loadSales(), loadPurchases()]);
    renderAll();
    toast('Todo restablecido a cero', 'success');
  } catch (err) { toast(err.message, 'error'); }
});

const clearInvBtn = document.getElementById('clearInvBtn');
if (clearInvBtn) clearInvBtn.addEventListener('click', async () => {
  if (!confirm('¿Vaciar SOLO el inventario? Las ventas se conservan.')) return;
  try {
    await API('/products/clear', { method: 'POST' });
    await loadProducts();
    renderInventory();
    toast('Inventario vaciado', 'success');
  } catch (err) { toast(err.message, 'error'); }
});

const clearSalesBtn = document.getElementById('clearSalesBtn');
if (clearSalesBtn) clearSalesBtn.addEventListener('click', async () => {
  if (!confirm('¿Vaciar SOLO el historial de ventas? El inventario se conserva.')) return;
  try {
    await API('/sales/clear', { method: 'POST' });
    await loadSales();
    renderSales();
    toast('Historial de ventas vaciado', 'success');
  } catch (err) { toast(err.message, 'error'); }
});

// ================= GLOBAL =================
const modalEl = $('#modal');
if (modalEl) modalEl.addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

// ================= ARRANQUE =================
(async function boot() {
  const params = new URLSearchParams(location.search);
  const prodParam = params.get('producto') || params.get('sku');

  if (state.token) {
    try {
      state.user = await API('/me');
      showApp();
      renderAll();
      updateNetworkInfo();
      navigateTo('dashboard');
      await Promise.all([loadProducts(), loadSales(), loadPurchases()]);
      if (state.user.rol === 'Administrador') await loadUsers();
      renderAll();
      return;
    } catch {
      localStorage.removeItem('token');
      state.token = null;
    }
  }

  showLanding();

  if (prodParam) {
    state.guestName = state.guestName || 'Cliente';
    try {
      const res = await fetch('/api/catalog');
      state.products = res.ok ? await res.json() : [];
    } catch { state.products = []; }
    showUserPortal();
    const ps = $('#portalSearch');
    if (ps) {
      ps.value = prodParam;
      renderUserCatalog();
      ps.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
})();