/* ===== MÓDULO FINANZAS LEONTECH (aditivo) ===== */
(function () {
  const FIN_PASS = 'App2028';
  const START = new Date(2026, 11, 1); // dic 2026
  const END = new Date(2027, 11, 31);  // dic 2027
  let current = new Date(START);
  let financeCache = {};

  function fmt(n) { return '$' + (+n || 0).toFixed(2); }
  function ymd(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  function today() { const d = new Date(); d.setHours(0,0,0,0); return d; }
  function isFuture(d) { return d > today(); }

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const token = localStorage.getItem('token');
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetch('/api' + path, { ...opts, headers });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Error');
    return data;
  }

  function askPassword() {
    return prompt('Contraseña para editar:') === FIN_PASS;
  }

  async function loadMonth() {
    const y = current.getFullYear(), m = current.getMonth() + 1;
    financeCache = await api(`/finance/month?year=${y}&month=${m}`);
    renderCalendar();
  }

  function renderCalendar() {
    const root = document.getElementById('financeContent');
    if (!root) return;
    const y = current.getFullYear(), m = current.getMonth();
    const first = new Date(y, m, 1);
    const last = new Date(y, m + 1, 0);
    const startDay = (first.getDay() + 6) % 7; // lunes=0
    const monthName = first.toLocaleDateString('es', { month: 'long', year: 'numeric' });

    let cells = '';
    for (let i = 0; i < startDay; i++) cells += '<div></div>';
    for (let d = 1; d <= last.getDate(); d++) {
      const date = new Date(y, m, d);
      const key = ymd(date);
      const dayData = financeCache[key] || null;
      const future = isFuture(date);
      const closed = dayData?.closed;
      const hasMov = dayData && ((dayData.cash||0) + (dayData.transfer||0) > 0 || (dayData.notes||'').trim());
      const cls = ['fin-day'];
      if (future) cls.push('fin-future');
      if (closed) cls.push('fin-closed');
      if (hasMov) cls.push('fin-has');
      cells += `
        <div class="${cls.join(' ')}" data-date="${key}">
          <div class="fin-day-num">${d}</div>
          ${hasMov ? '<span class="fin-dot"></span>' : ''}
          ${closed ? '<span class="fin-lock">🔒</span>' : ''}
        </div>`;
    }

    root.innerHTML = `
      <div class="flex items-center justify-between mb-4">
        <button id="finPrev" class="btn-secondary">← Anterior</button>
        <h2 class="text-xl font-bold capitalize">${monthName}</h2>
        <button id="finNext" class="btn-secondary">Siguiente →</button>
      </div>
      <div class="fin-weekdays">
        ${['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d => `<div>${d}</div>`).join('')}
      </div>
      <div class="fin-grid">${cells}</div>
      <div class="mt-6 card">
        <h3 class="font-semibold mb-3">Cerrar caja del mes</h3>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="stat-card"><div class="stat-value text-emerald-400" id="finTotalCash">$0.00</div><div class="stat-label">Total efectivo</div></div>
          <div class="stat-card"><div class="stat-value text-brand-300" id="finTotalTrans">$0.00</div><div class="stat-label">Total transferencia</div></div>
          <div class="stat-card"><div class="stat-value text-white" id="finTotalAll">$0.00</div><div class="stat-label">Total + transferencia</div></div>
        </div>
        <button id="finCloseMonth" class="btn-primary mt-3">Cerrar caja del mes</button>
      </div>
    `;

    document.getElementById('finPrev').onclick = () => {
      current = new Date(y, m - 1, 1);
      if (current < START) current = new Date(START);
      loadMonth();
    };
    document.getElementById('finNext').onclick = () => {
      current = new Date(y, m + 1, 1);
      if (current > END) current = new Date(END.getFullYear(), END.getMonth(), 1);
      loadMonth();
    };
    document.querySelectorAll('.fin-day').forEach(el => {
      el.onclick = () => openDay(el.dataset.date);
    });
    updateMonthTotals();
    document.getElementById('finCloseMonth').onclick = closeMonth;
  }

  function updateMonthTotals() {
    let cash = 0, trans = 0;
    Object.values(financeCache).forEach(d => {
      cash += +d.cash || 0;
      trans += +d.transfer || 0;
    });
    const c = document.getElementById('finTotalCash');
    const t = document.getElementById('finTotalTrans');
    const a = document.getElementById('finTotalAll');
    if (c) c.textContent = fmt(cash);
    if (t) t.textContent = fmt(trans);
    if (a) a.textContent = fmt(cash + trans);
  }

  async function openDay(dateKey) {
    const d = new Date(dateKey + 'T00:00:00');
    const future = isFuture(d);
    const day = financeCache[dateKey] || { date: dateKey, products: [], cash: 0, transfer: 0, transferRef: '', notes: '', closed: false };
    const canEdit = future || !day.closed;
    const body = `
      <h3 class="text-lg font-bold mb-2">${dateKey} ${future ? '(futuro)' : '(pasado/hoy)'}</h3>
      <div class="space-y-3">
        <div class="grid grid-cols-2 gap-2">
          <div><label class="text-xs text-slate-400">Efectivo</label><input id="finCash" type="number" min="0" step="0.01" value="${day.cash||0}" class="input" ${canEdit?'':'disabled'}></div>
          <div><label class="text-xs text-slate-400">Transferencia (monto)</label><input id="finTrans" type="number" min="0" step="0.01" value="${day.transfer||0}" class="input" ${canEdit?'':'disabled'}></div>
        </div>
        <div><label class="text-xs text-slate-400">Referencia transferencia</label><input id="finRef" type="text" value="${day.transferRef||''}" class="input" ${canEdit?'':'disabled'}></div>
        <div><label class="text-xs text-slate-400">Anotaciones</label><textarea id="finNotes" class="input" rows="3" ${canEdit?'':'disabled'}>${day.notes||''}</textarea></div>
        <div>
          <div class="flex justify-between items-center mb-2">
            <span class="text-sm font-semibold">Productos del día</span>
            ${canEdit ? '<button id="finAddProd" class="btn-secondary text-xs">+ Agregar producto</button>' : ''}
          </div>
          <div id="finProdList" class="space-y-2"></div>
        </div>
      </div>
      <div class="flex gap-2 mt-4">
        <button onclick="window.closeModal()" class="btn-secondary flex-1">Cerrar</button>
        ${canEdit ? '<button id="finSaveDay" class="btn-primary flex-1">Guardar día</button>' : ''}
        ${!day.closed && !future ? '<button id="finCloseDay" class="btn-danger flex-1">Cerrar caja del día</button>' : ''}
      </div>
    `;
    window.showModal(body);
    renderDayProducts(day, canEdit);
    if (canEdit) {
      document.getElementById('finAddProd').onclick = () => addProductToDay(day);
      document.getElementById('finSaveDay').onclick = () => saveDay(day);
      if (document.getElementById('finCloseDay')) {
        document.getElementById('finCloseDay').onclick = () => closeDay(day);
      }
    }
  }

  function renderDayProducts(day, canEdit) {
    const list = document.getElementById('finProdList');
    if (!list) return;
    if (!day.products || !day.products.length) {
      list.innerHTML = '<p class="text-slate-500 text-sm">Sin productos</p>';
      return;
    }
    list.innerHTML = day.products.map((p, i) => `
      <div class="flex items-center justify-between p-2 bg-white/5 rounded gap-2">
        <div class="min-w-0 flex-1">
          <div class="text-sm font-medium truncate">${p.nombre}</div>
          <div class="text-xs text-slate-400">${p.sku} · compra ${fmt(p.costo)} · venta ${fmt(p.precio)} · x${p.qty}</div>
        </div>
        ${canEdit ? `<button class="text-red-400 text-xs" onclick="window.__finRemoveProd(${i})">✕</button>` : ''}
      </div>
    `).join('');
    window.__finRemoveProd = (i) => {
      day.products.splice(i, 1);
      renderDayProducts(day, canEdit);
    };
  }

  async function addProductToDay(day) {
    const q = prompt('Buscar producto por nombre o SKU:');
    if (!q) return;
    const all = await api('/products');
    const found = all.filter(p => p.nombre.toLowerCase().includes(q.toLowerCase()) || p.sku.toLowerCase().includes(q.toLowerCase()));
    let prod = found[0];
    if (!prod) {
      if (!confirm('No existe. ¿Crearlo nuevo?')) return;
      const nombre = prompt('Nombre del producto:');
      if (!nombre) return;
      const costo = +prompt('Precio de compra:', '0') || 0;
      const precio = +prompt('Precio de venta:', '0') || 0;
      const qty = +prompt('Cantidad:', '1') || 1;
      prod = await api('/products', { method: 'POST', body: JSON.stringify({
        sku: 'FIN-' + Date.now(), nombre, categoria: 'Accesorios',
        costo, precio, stock: qty, stockMin: 0, ubicacion: 'Taller'
      })});
    } else {
      const qty = +prompt('Cantidad:', '1') || 1;
      prod = { ...prod, qty };
    }
    day.products = day.products || [];
    day.products.push({ sku: prod.sku, nombre: prod.nombre, costo: prod.costo, precio: prod.precio, qty: prod.qty || 1 });
    renderDayProducts(day, true);
  }

  async function saveDay(day) {
    day.cash = +document.getElementById('finCash').value || 0;
    day.transfer = +document.getElementById('finTrans').value || 0;
    day.transferRef = document.getElementById('finRef').value.trim();
    day.notes = document.getElementById('finNotes').value.trim();
    try {
      await api('/finance/day', { method: 'POST', body: JSON.stringify(day) });
      financeCache[day.date] = day;
      window.closeModal();
      loadMonth();
    } catch (e) { alert(e.message); }
  }

  async function closeDay(day) {
    if (!askPassword()) return;
    day.cash = +document.getElementById('finCash').value || 0;
    day.transfer = +document.getElementById('finTrans').value || 0;
    day.transferRef = document.getElementById('finRef').value.trim();
    day.notes = document.getElementById('finNotes').value.trim();
    day.closed = true;
    try {
      await api('/finance/day', { method: 'POST', body: JSON.stringify(day) });
      financeCache[day.date] = day;
      window.closeModal();
      loadMonth();
    } catch (e) { alert(e.message); }
  }

  async function closeMonth() {
    if (!askPassword()) return;
    const y = current.getFullYear(), m = current.getMonth() + 1;
    try {
      const res = await api('/finance/close-month', { method: 'POST', body: JSON.stringify({ year: y, month: m }) });
      alert(`Mes cerrado.\nEfectivo: ${fmt(res.cash)}\nTransferencia: ${fmt(res.transfer)}\nTotal: ${fmt(res.total)}`);
      loadMonth();
    } catch (e) { alert(e.message); }
  }

  window.initFinance = function () {
    const view = document.querySelector('[data-section="finance"]');
    if (!view) return;
    loadMonth();
  };
})();