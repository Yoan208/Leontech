// ================= ESTADO =================
const state = {
  token: localStorage.getItem('token') || null,
  user: null,
  products: [],
  sales: [],
  users: [],
  purchases: [],
  cart: [],
  currentView: 'dashboard',
  editingProduct: null,
  editingUser: null
};

// ================= UTILS =================
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const fmt = (n) => '$' + (+n || 0).toFixed(2);
const API = (path, opts = {}) => {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  return fetch('/api' + path, { ...opts, headers }).then(async r => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Error en la solicitud');
    return data;
  });
};

function toast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  $('#toastContainer').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(40px)'; setTimeout(() => el.remove(), 300); }, 3200);
}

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

// ================= LOGIN =================
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#loginError').classList.add('hidden');
  try {
    const data = await API('/login', {
      method: 'POST',
      body: JSON.stringify({ usuario: $('#loginUser').value.trim(), password: $('#loginPass').value })
    });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('token', data.token);
    await initApp();
  } catch (err) {
    $('#loginError').textContent = err.message;
    $('#loginError').classList.remove('hidden');
  }
});

$('#logoutBtn').addEventListener('click', () => {
  localStorage.removeItem('token');
  state.token = null;
  state.user = null;
  location.reload();
});

// ================= INICIO =================
async function initApp() {
  if (!state.token) return showLogin();
  try {
    state.user = await API('/me');
    await Promise.all([loadProducts(), loadSales(), loadPurchases()]);
    if (state.user.rol === 'Administrador') await loadUsers();
    showApp();
    renderAll();
    updateNetworkInfo();
    navigateTo('dashboard');
  } catch {
    localStorage.removeItem('token');
    state.token = null;
    showLogin();
  }
}

function showLogin() {
  $('#loginView').classList.remove('hidden');
  $('#appView').classList.add('hidden');
}
function showApp() {
  $('#loginView').classList.add('hidden');
  $('#appView').classList.remove('hidden');
  $('#userName').textContent = state.user.nombre;
  $('#userRole').textContent = state.user.rol;
  $('#userInitial').textContent = state.user.nombre[0].toUpperCase();
  $$('.admin-only').forEach(el => el.classList.toggle('hidden', state.user.rol !== 'Administrador'));
}

async function updateNetworkInfo() {
  try {
    const net = await fetch('/api/network').then(r => r.json());
    if (net.ips.length) $('#netInfo').textContent = `🌐 ${net.ips[0]}:${net.port}`;
  } catch {}
}

// ================= NAVEGACIÓN =================
$$('#navMenu [data-view]').forEach(btn => {
  btn.addEventListener('click', () => navigateTo(btn.dataset.view));
});
$('#menuBtn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));

function navigateTo(view) {
  state.currentView = view;
  $$('.view').forEach(v => v.classList.toggle('hidden', v.dataset.section !== view));
  $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  const titles = { dashboard: 'Dashboard', pos: 'Punto de venta', inventory: 'Inventario', sales: 'Historial de ventas', users: 'Usuarios', purchases: 'Compras por pieza' };
  $('#pageTitle').textContent = titles[view] || 'Panel';
  $('#sidebar').classList.remove('open');
  if (view === 'dashboard') renderDashboard();
  if (view === 'pos') renderPOS();
  if (view === 'inventory') renderInventory();
  if (view === 'sales') renderSales();
  if (view === 'users') renderUsers();
  if (view === 'purchases') renderPurchases();
}

// ================= DATA =================
async function loadProducts() { state.products = await API('/products'); }
async function loadSales() { state.sales = await API('/sales'); }
async function loadUsers() { state.users = await API('/users'); }
async function loadPurchases() { state.purchases = await API('/purchases'); }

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

  $('#statsGrid').innerHTML = `
    <div class="stat-card"><div class="stat-value">${totalProducts}</div><div class="stat-label">Productos</div></div>
    <div class="stat-card"><div class="stat-value">${totalStock}</div><div class="stat-label">Unidades en stock</div></div>
    <div class="stat-card"><div class="stat-value text-brand-300">${fmt(totalSales)}</div><div class="stat-label">Ingresos totales</div></div>
    <div class="stat-card"><div class="stat-value text-emerald-400">${fmt(totalProfit)}</div><div class="stat-label">Ganancia neta</div></div>
  `;

  $('#lowStockList').innerHTML = (lowStock.length + outStock.length) === 0
    ? '<p class="text-slate-400 text-sm">Todo el inventario está en buen nivel ✅</p>'
    : [...outStock.map(p => ({ ...p, out: true })), ...lowStock].slice(0, 8).map(p => `
      <div class="flex items-center justify-between p-2 rounded-lg bg-white/5">
        <div><div class="text-sm font-medium">${p.nombre}</div><div class="text-xs text-slate-400">${p.sku}</div></div>
        <span class="text-xs px-2 py-1 rounded ${p.out ? 'bg-red-500/20 text-red-300' : 'bg-yellow-500/20 text-yellow-300'}">${p.out ? 'Sin stock' : p.stock + ' u.'}</span>
      </div>`).join('');

  const recent = [...state.sales].sort((a, b) => b.id - a.id).slice(0, 5);
  $('#recentSales').innerHTML = recent.length === 0
    ? '<p class="text-slate-400 text-sm">Aún no hay ventas registradas</p>'
    : recent.map(v => `
      <div class="flex items-center justify-between p-2 rounded-lg bg-white/5">
        <div><div class="text-sm font-medium">Venta #${v.id}</div><div class="text-xs text-slate-400">${new Date(v.fecha).toLocaleString('es')}</div></div>
        <div class="text-right"><div class="text-sm font-bold text-brand-300">${fmt(v.total)}</div><div class="text-xs text-emerald-400">+${fmt(v.ganancia)}</div></div>
      </div>`).join('');
}

// ================= POS =================
function renderPOS() {
  renderPosProducts();
  renderCart();
}

function renderPosProducts() {
  const q = $('#posSearch').value.toLowerCase().trim();
  const cat = $('#posCat').value;
  const list = state.products.filter(p =>
    (!q || p.nombre.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) &&
    (!cat || p.categoria === cat)
  );
  $('#posProducts').innerHTML = list.length === 0
    ? '<p class="text-slate-400 text-sm p-4">No hay productos que coincidan</p>'
    : list.map(p => `
      <div class="product-card ${p.stock === 0 ? 'disabled' : ''}" onclick="addToCart(${p.id})">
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
$('#posSearch').addEventListener('input', renderPosProducts);
$('#posCat').addEventListener('change', renderPosProducts);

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
        <button class="w-7 h-7 rounded bg-white/10 hover:bg-white/20 text-sm" onclick="changeQty(${c.productId},-1)">−</button>
        <span class="text-sm w-6 text-center">${c.qty}</span>
        <button class="w-7 h-7 rounded bg-white/10 hover:bg-white/20 text-sm" onclick="changeQty(${c.productId},1)">+</button>
        <button class="w-7 h-7 rounded bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs" onclick="removeFromCart(${c.productId})">✕</button>
      </div>`;
    }).join('');
  }
  let total = 0, cost = 0;
  state.cart.forEach(c => {
    const p = state.products.find(x => x.id === c.productId);
    total += p.precio * c.qty;
    cost += p.costo * c.qty;
  });
  $('#cartTotal').textContent = fmt(total);
  $('#cartCost').textContent = fmt(cost);
  $('#cartProfit').textContent = fmt(total - cost);
}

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

$('#checkoutBtn').addEventListener('click', async () => {
  if (state.cart.length === 0) return toast('El carrito está vacío', 'error');
  try {
    const sale = await API('/sales', { method: 'POST', body: JSON.stringify({ items: state.cart }) });
    state.cart = [];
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
      <div class="flex justify-between"><span class="text-slate-400">Total</span><span class="font-bold text-lg">${fmt(sale.total)}</span></div>
      <div class="flex justify-between"><span class="text-slate-400">Costo</span><span>${fmt(sale.costoTotal)}</span></div>
      <div class="flex justify-between"><span class="text-slate-400">Ganancia</span><span class="text-emerald-400 font-semibold">${fmt(sale.ganancia)}</span></div>
    </div>
    <button onclick="closeModal()" class="btn-primary w-full mt-4">Cerrar</button>
  `);
}

// ================= INVENTARIO =================
function renderInventory() {
  const q = $('#invSearch').value.toLowerCase().trim();
  const cat = $('#invCat').value;
  const stk = $('#invStock').value;
  const list = state.products.filter(p => {
    if (q && !(p.nombre.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))) return false;
    if (cat && p.categoria !== cat) return false;
    if (stk === 'low' && !(p.stock > 0 && p.stock <= p.stockMin)) return false;
    if (stk === 'out' && p.stock !== 0) return false;
    return true;
  });
  $('#invTable').innerHTML = list.length === 0
    ? '<tr><td colspan="9" class="text-center text-slate-400 py-6">Sin resultados</td></tr>'
    : list.map(p => `
      <tr class="border-b border-white/5 hover:bg-white/5">
        <td class="py-2 px-2 font-mono text-xs text-slate-400">${p.sku}</td>
        <td class="py-2 px-2">${p.nombre}</td>
        <td class="py-2 px-2"><span class="text-xs px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-300">${p.categoria}</span></td>
        <td class="py-2 px-2 text-right">${fmt(p.costo)}</td>
        <td class="py-2 px-2 text-right font-medium">${fmt(p.precio)}</td>
        <td class="py-2 px-2 text-right ${p.stock === 0 ? 'text-red-400' : p.stock <= p.stockMin ? 'text-yellow-400' : ''}">${p.stock}</td>
        <td class="py-2 px-2 text-right text-xs">${p.caja || '—'}</td>
        <td class="py-2 px-2 text-xs">${p.ubicacion || 'Taller'}</td>
        <td class="py-2 px-2 text-right admin-only ${state.user.rol !== 'Administrador' ? 'hidden' : ''}">
          <button class="text-brand-400 hover:text-brand-300 text-xs mr-2" onclick="editProduct(${p.id})">Editar</button>
          <button class="text-red-400 hover:text-red-300 text-xs" onclick="deleteProduct(${p.id})">Eliminar</button>
        </td>
      </tr>`).join('');
}
$('#invSearch').addEventListener('input', renderInventory);
$('#invCat').addEventListener('change', renderInventory);
$('#invStock').addEventListener('change', renderInventory);

$('#addProductBtn').addEventListener('click', () => productModal());
window.editProduct = (id) => {
  state.editingProduct = state.products.find(p => p.id === id);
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

// ===== FORMULARIO DE PRODUCTO =====
function productModal(p = null) {
  const isEdit = !!p;
  const CLASIF_COVER = [
    { value: 'Sencillo', label: 'Sencillo' },
    { value: 'Robotico', label: 'Robótico' },
    { value: 'Transparente', label: 'Transparente' },
    { value: 'Bryan', label: 'Bryan' }
  ];

  if (isEdit) {
    p = { ...p };
    showModal(`
      <h3 class="text-lg font-bold mb-4">Editar producto</h3>
      <form id="productForm" class="space-y-3">
        <div>
          <label class="text-xs text-slate-400 mb-1 block">Categoría</label>
          <select name="categoria" id="fCategoria" class="input">
            ${['Cover','Pantallas','Micas','Accesorios','Baterias'].map(c => `<option ${p.categoria===c?'selected':''}>${c}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="text-xs text-slate-400 mb-1 block">Nombre / modelo</label>
          <input name="nombre" id="fNombre" value="${p.nombre}" class="input" required>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">SKU</label>
            <input name="sku" id="fSku" value="${p.sku}" class="input" required>
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Stock</label>
            <input name="stock" type="number" min="0" value="${p.stock}" class="input">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Precio venta</label>
            <input name="precio" type="number" min="0" value="${p.precio}" class="input">
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Costo</label>
            <input name="costo" type="number" min="0" value="${p.costo}" class="input">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">N° de caja</label>
            <input name="caja" value="${p.caja || ''}" class="input" placeholder="Ej: C-01">
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Ubicación</label>
            <select name="ubicacion" class="input">
              <option ${p.ubicacion==='Taller'?'selected':''}>Taller</option>
              <option ${p.ubicacion==='Brayan'?'selected':''}>Brayan</option>
            </select>
          </div>
        </div>
        <div>
          <label class="text-xs text-slate-400 mb-1 block">Stock mínimo</label>
          <input name="stockMin" type="number" min="0" value="${p.stockMin}" class="input">
        </div>
        <div class="flex gap-2 pt-2">
          <button type="button" onclick="closeModal()" class="btn-secondary flex-1">Cancelar</button>
          <button type="submit" class="btn-primary flex-1">Guardar</button>
        </div>
      </form>
    `);
    $('#productForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      try {
        await API('/products/' + p.id, { method: 'PUT', body: JSON.stringify(data) });
        await loadProducts();
        renderInventory();
        closeModal();
        toast('Producto actualizado', 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
    return;
  }

  showModal(`
    <h3 class="text-lg font-bold mb-4">Agregar producto</h3>
    <form id="productForm" class="space-y-3">
      <div>
        <label class="text-xs text-slate-400 mb-1 block">Categoría</label>
        <select name="categoria" id="fCategoria" class="input">
          ${['Cover','Pantallas','Micas','Accesorios','Baterias'].map(c => `<option>${c}</option>`).join('')}
        </select>
      </div>

      <div class="relative">
        <label class="text-xs text-slate-400 mb-1 block">Modelo</label>
        <input id="fModelo" type="text" placeholder="Escribe para buscar o crear nuevo..." class="input" autocomplete="off">
        <div id="modelSuggest" class="hidden absolute z-10 left-0 right-0 mt-1 bg-ink-700 border border-white/10 rounded-lg max-h-40 overflow-y-auto"></div>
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
            <input id="fCosto" type="number" min="0" value="0" class="input">
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Precio de venta</label>
            <input id="fPrecio" type="number" min="0" value="0" class="input">
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">N° de caja</label>
            <input id="fCaja" type="text" placeholder="Ej: C-01" class="input">
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Ubicación</label>
            <select id="fUbicacion" class="input">
              <option>Taller</option>
              <option>Brayan</option>
            </select>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Cantidad</label>
            <input id="fQty" type="number" min="0" value="1" class="input">
          </div>
          <div>
            <label class="text-xs text-slate-400 mb-1 block">Stock mínimo</label>
            <input id="fStockMin" type="number" min="0" value="2" class="input">
          </div>
        </div>
        <div>
          <label class="text-xs text-slate-400 mb-1 block">SKU / código (opcional)</label>
          <input id="fSku" type="text" placeholder="Auto si vacío" class="input">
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
  const suggestBox = $('#modelSuggest');
  const rowsWrap = $('#rowsWrap');
  const coverWrap = $('#coverWrap');
  const nonCoverWrap = $('#nonCoverWrap');
  const dupWarn = $('#dupWarning');

  function normalize(s) {
    return (s || '').toString().toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ').trim();
  }

  function cleanModelo(s) {
    return (s || '').toString().trim().replace(/\s+/g, ' ');
  }

  function baseModelName(modelo) {
    return modelo.replace(/\s+(Sencillo|Transparente|Rob[oó]tico|Bryan)$/i, '').trim();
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
    if (cat === 'Cover') {
      return clasif ? `Cover ${modelo} ${clasif}` : `Cover ${modelo}`;
    }
    if (cat === 'Pantallas') {
      return `Pantalla - ${modelo}`;
    }
    return modelo;
  }

  let allModelNames = [];
  function refreshSuggestions() {
    const cat = catSel.value;
    if (cat === 'Cover') {
      const covers = state.products.filter(p => p.categoria === 'Cover');
      const bases = covers.map(p => baseModelName(p.nombre.replace(/^Cover\s+/i, '')));
      allModelNames = [...new Set(bases)].sort();
    } else if (cat === 'Pantallas') {
      const covers = state.products.filter(p => p.categoria === 'Cover');
      const bases = covers.map(p => baseModelName(p.nombre.replace(/^Cover\s+/i, '')));
      const pantallas = state.products.filter(p => p.categoria === 'Pantallas');
      const pantBases = pantallas.map(p => p.nombre.replace(/^Pantalla\s*-\s*/i, '').trim());
      allModelNames = [...new Set([...bases, ...pantBases])].sort();
    } else {
      const list = state.products.filter(p => p.categoria === cat);
      allModelNames = [...new Set(list.map(p => p.nombre))].sort();
    }
  }
  refreshSuggestions();

  function showSuggestions(q) {
    const term = normalize(q);
    if (!term) { suggestBox.classList.add('hidden'); return; }
    const matches = allModelNames.filter(m => normalize(m).includes(term)).slice(0, 8);
    if (!matches.length) { suggestBox.classList.add('hidden'); return; }
    suggestBox.innerHTML = matches.map(m => `
      <div class="px-3 py-2 text-sm cursor-pointer hover:bg-white/10" data-model="${m.replace(/"/g, '&quot;')}">${m}</div>
    `).join('');
    suggestBox.classList.remove('hidden');
    $$('#modelSuggest > div').forEach(el => {
      el.addEventListener('click', () => {
        modeloInput.value = el.dataset.model;
        suggestBox.classList.add('hidden');
      });
    });
  }

  modeloInput.addEventListener('input', () => showSuggestions(modeloInput.value));
  modeloInput.addEventListener('focus', () => { if (modeloInput.value) showSuggestions(modeloInput.value); });
  document.addEventListener('click', (e) => {
    if (!suggestBox.contains(e.target) && e.target !== modeloInput) suggestBox.classList.add('hidden');
  });

  catSel.addEventListener('change', () => {
    const isCover = catSel.value === 'Cover';
    coverWrap.classList.toggle('hidden', !isCover);
    nonCoverWrap.classList.toggle('hidden', isCover);
    refreshSuggestions();
    rowsWrap.innerHTML = '';
    if (isCover) addRow();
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
        <input type="number" min="0" value="1" class="input clasif-qty">
      </div>
      <div class="col-span-3">
        <label class="text-xs text-slate-400 mb-1 block">Precio venta</label>
        <input type="number" min="0" value="4000" class="input clasif-precio">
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
          ubicacion: 'Taller'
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
      } catch (err) { toast(err.message, 'error'); }
    } else {
      const costo = +$('#fCosto').value || 0;
      const precio = +$('#fPrecio').value || 0;
      const caja = $('#fCaja').value.trim();
      const ubicacion = $('#fUbicacion').value;
      const qty = +$('#fQty').value || 0;
      const stockMin = +$('#fStockMin').value || 2;
      let sku = $('#fSku').value.trim();
      if (!sku) sku = buildSku(cat, modeloRaw, null);
      const nombre = modelName(cat, modeloRaw, null);
      const payload = {
        sku, nombre, categoria: cat,
        costo, precio, stock: qty, stockMin,
        caja, ubicacion
      };
      try {
        const res = await API('/products/upsert', { method: 'POST', body: JSON.stringify(payload) });
        await loadProducts();
        renderInventory();
        closeModal();
        if (res.merged) toast(`Stock sumado: ${res.product.nombre} → ${res.product.stock} u.`, 'success');
        else toast('Producto agregado', 'success');
      } catch (err) { toast(err.message, 'error'); }
    }
  });
}

// ===== Import/Export =====
$('#importBtn').addEventListener('click', async () => {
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
            caja: obj.caja || '', ubicacion: obj.ubicacion || 'Taller'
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

$('#exportJson').addEventListener('click', () => {
  downloadFile(JSON.stringify({ products: state.products }, null, 2), 'inventario.json', 'application/json');
});
$('#exportCsv').addEventListener('click', () => {
  const headers = ['sku','nombre','categoria','costo','precio','stock','stockMin','caja','ubicacion'];
  const rows = state.products.map(p => headers.map(h => `"${p[h] ?? ''}"`).join(','));
  downloadFile([headers.join(','), ...rows].join('\n'), 'inventario.csv', 'text/csv');
});
$('#downloadTemplate').addEventListener('click', () => {
  const csv = 'sku,nombre,categoria,costo,precio,stock,stockMin,caja,ubicacion\nCOV-100,Cover iPhone 14 Silicona,Cover,2.5,8,20,5,C-01,Taller\nPAN-100,Pantalla Samsung A53,Pantallas,30,65,5,2,C-02,Brayan';
  downloadFile(csv, 'plantilla_productos.csv', 'text/csv');
});

// ================= VENTAS =================
function renderSales() {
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

$('#addPurchaseBtn').addEventListener('click', () => purchaseModal());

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
          <input name="costo" type="number" min="0" value="${p.costo}" class="input">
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

$('#addUserBtn').addEventListener('click', () => userModal());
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
$('#resetBtn').addEventListener('click', async () => {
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
window.closeModal = closeModal;
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

// ================= ARRANQUE =================
initApp();