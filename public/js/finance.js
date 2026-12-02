/* ===== FINANZAS LEONTECH v6 · usa finance.html ===== */
console.log('[finance.js] v6 cargado');

(function () {
  'use strict';

  const FIN_PASS = 'App2028';
  const START_YEAR = 2026;
  const END_YEAR = 2027;

  let currentYear = START_YEAR;
  let currentMonth = 11;
  let financeCache = {};
  let inventory = [];
  let currentDay = null;

  const $ = (id) => document.getElementById(id);
  const fmt = (n) => '$' + (+n || 0).toFixed(2);
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const today = () => { const d = new Date(); d.setHours(0,0,0,0); return d; };
  const isFuture = (d) => d > today();

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const token = localStorage.getItem('token');
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = await fetch('/api' + path, { ...opts, headers });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Error');
    return data;
  }

  function askPassword() { return prompt('Contraseña para editar:') === FIN_PASS; }

  /* ===== INICIALIZACIÓN ===== */
  async function initFinance() {
    console.log('[finance] init v6');
    // Cargar el HTML de finanzas dentro de #financeContent
    const root = $('financeContent');
    if (!root) return;
    try {
      const res = await fetch('/finance.html');
      const html = await res.text();
      root.innerHTML = html;
    } catch (e) {
      root.innerHTML = '<p class="text-red-400">No se pudo cargar finance.html</p>';
      return;
    }
    // Ocultar vistas y mostrar años
    showView('years');
    bindButtons();
    try { inventory = await api('/products'); } catch { inventory = []; }
  }

  function showView(name) {
    ['years','months','days','day'].forEach(v => {
      const el = $('view' + v.charAt(0).toUpperCase() + v.slice(1));
      if (el) el.classList.toggle('hidden', v !== name);
    });
  }

  function bindButtons() {
    document.querySelectorAll('.fin-year-big').forEach(btn => {
      btn.onclick = () => { currentYear = +btn.dataset.year; renderMonths(); };
    });
    const by = $('backYears'); if (by) by.onclick = () => showView('years');
    const bm = $('backMonths'); if (bm) bm.onclick = () => renderMonths();
    const bd = $('backDays'); if (bd) bd.onclick = () => renderDays();
  }

  /* ===== MESES ===== */
  function renderMonths() {
    showView('months');
    $('monthsYear').textContent = currentYear;
    const names = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
    const months = currentYear === 2026 ? [11] : [0,1,2,3,4,5,6,7,8,9,10,11];
    const grid = $('monthsGrid');
    grid.innerHTML = months.map(m => `
      <button class="fin-month-big" data-month="${m}">
        <small>${String(m+1).padStart(2,'0')}</small>
        <b>${names[m]}</b>
      </button>
    `).join('');
    grid.querySelectorAll('.fin-month-big').forEach(btn => {
      btn.onclick = () => { currentMonth = +btn.dataset.month; loadMonth(); };
    });
  }

  /* ===== DÍAS ===== */
  async function loadMonth() {
    try {
      financeCache = await api(`/finance/month?year=${currentYear}&month=${currentMonth+1}`);
    } catch { financeCache = {}; }
    renderDays();
  }

  function renderDays() {
    showView('days');
    const y = currentYear, m = currentMonth;
    const first = new Date(y, m, 1);
    const last = new Date(y, m+1, 0);
    const startDay = (first.getDay() + 6) % 7;
    $('daysTitle').textContent = first.toLocaleDateString('es', { month:'long', year:'numeric' });
    const grid = $('daysGrid');
    let html = '';
    for (let i = 0; i < startDay; i++) html += '<div></div>';
    for (let d = 1; d <= last.getDate(); d++) {
      const date = new Date(y, m, d);
      const key = ymd(date);
      const data = financeCache[key] || null;
      const has = data && ((+data.cash||0)+(+data.transfer||0) > 0 || (data.notes||'').trim() || (data.products||[]).length);
      html += `
        <div class="fin-day" data-date="${key}">
          <div class="fin-day-num">${d}</div>
          ${has ? '<span class="fin-dot"></span>' : ''}
          ${data && data.closed ? '<span class="fin-lock">🔒</span>' : ''}
        </div>`;
    }
    grid.innerHTML = html;
    grid.querySelectorAll('.fin-day').forEach(el => {
      el.onclick = () => openDay(el.dataset.date);
    });
  }

  /* ===== DÍA (TABLA) ===== */
  async function openDay(dateKey) {
    showView('day');
    const d = new Date(dateKey + 'T00:00:00');
    const future = isFuture(d);
    currentDay = financeCache[dateKey] || { date: dateKey, products: [], cash: 0, transfer: 0, transferRef: '', notes: '', closed: false };
    const canEdit = future || !currentDay.closed;
    $('dayTitle').textContent = d.toLocaleDateString('es', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
    $('dayBadge').textContent = currentDay.closed ? 'Cerrado' : (future ? 'Futuro' : 'Pasado/Hoy');
    $('finRef').value = currentDay.transferRef || '';
    $('finNotes').value = currentDay.notes || '';
    $('finRef').disabled = !canEdit;
    $('finNotes').disabled = !canEdit;
    renderRows(canEdit);
    $('addSale').style.display = canEdit ? '' : 'none';
    $('saveDay').style.display = canEdit ? '' : 'none';
    $('closeDay').style.display = (!currentDay.closed && !future) ? '' : 'none';
    $('addSale').onclick = () => addSale(canEdit);
    $('saveDay').onclick = () => saveDay(canEdit);
    $('closeDay').onclick = () => closeDay(canEdit);
  }

  function renderRows(canEdit) {
    const rows = (currentDay.products || []).map((p, i) => `
      <tr>
        <td>${p.nombre}<div class="text-xs text-slate-400">${p.sku}</div></td>
        <td class="ta-r">${fmt(p.costo)}</td>
        <td class="ta-r">${fmt(p.precio)}</td>
        <td class="ta-c">${p.qty}</td>
        <td class="ta-c"><input type="radio" name="pago-${i}" ${p.formaPago==='transferencia'?'checked':''} ${canEdit?'':'disabled'} onchange="window.__finPago(${i},'transferencia')"></td>
        <td class="ta-c"><input type="radio" name="pago-${i}" ${p.formaPago==='efectivo'?'checked':''} ${canEdit?'':'disabled'} onchange="window.__finPago(${i},'efectivo')"></td>
        <td class="ta-r">${canEdit ? `<button class="fin-btn fin-btn-danger" onclick="window.__finDel(${i})">✕</button>` : ''}</td>
      </tr>
    `).join('');
    $('dayRows').innerHTML = rows || '<tr><td colspan="7" class="ta-c" style="color:#94a3b8">Sin ventas registradas</td></tr>';
    updateTotals();
    window.__finPago = (i, forma) => { currentDay.products[i].formaPago = forma; renderRows(canEdit); };
    window.__finDel = (i) => { currentDay.products.splice(i, 1); renderRows(canEdit); };
  }

  function updateTotals() {
    const cash = (currentDay.products||[]).filter(p => p.formaPago==='efectivo').reduce((s,p)=>s+p.precio*p.qty,0);
    const trans = (currentDay.products||[]).filter(p => p.formaPago==='transferencia').reduce((s,p)=>s+p.precio*p.qty,0);
    $('totalCash').textContent = fmt(cash);
    $('totalTrans').textContent = fmt(trans);
    $('totalAll').textContent = fmt(cash + trans);
  }

  async function addSale(canEdit) {
    const q = prompt('Buscar producto por nombre o SKU:');
    if (!q) return;
    const found = inventory.filter(p => p.nombre.toLowerCase().includes(q.toLowerCase()) || p.sku.toLowerCase().includes(q.toLowerCase()));
    let prod = found[0];
    if (!prod) {
      if (!confirm('No existe. ¿Crearlo nuevo?')) return;
      const nombre = prompt('Nombre del producto:');
      if (!nombre) return;
      const costo = +prompt('Precio de compra:', '0') || 0;
      const precio = +prompt('Precio de venta:', '0') || 0;
      const qty = +prompt('Cantidad:', '1') || 1;
      const created = await api('/products', { method: 'POST', body: JSON.stringify({
        sku: 'FIN-' + Date.now(), nombre, categoria: 'Accesorios', costo, precio, stock: qty, stockMin: 0, ubicacion: 'Taller'
      })});
      try { await api('/products/' + created.id, { method: 'PUT', body: JSON.stringify({ stock: 0 }) }); } catch {}
      currentDay.products = currentDay.products || [];
      currentDay.products.push({ sku: created.sku, nombre: created.nombre, costo: created.costo, precio: created.precio, qty, formaPago: 'efectivo' });
    } else {
      const qty = +prompt('Cantidad:', '1') || 1;
      if (prod.stock < qty) { alert(`Stock insuficiente. Disponible: ${prod.stock} u.`); return; }
      try { await api('/products/' + prod.id, { method: 'PUT', body: JSON.stringify({ stock: Math.max(0, prod.stock - qty) }) }); } catch {}
      currentDay.products = currentDay.products || [];
      currentDay.products.push({ sku: prod.sku, nombre: prod.nombre, costo: prod.costo, precio: prod.precio, qty, formaPago: 'efectivo' });
    }
    renderRows(canEdit);
  }

  async function saveDay(canEdit) {
    currentDay.transferRef = $('finRef').value.trim();
    currentDay.notes = $('finNotes').value.trim();
    currentDay.cash = (currentDay.products||[]).filter(p=>p.formaPago==='efectivo').reduce((s,p)=>s+p.precio*p.qty,0);
    currentDay.transfer = (currentDay.products||[]).filter(p=>p.formaPago==='transferencia').reduce((s,p)=>s+p.precio*p.qty,0);
    try {
      await api('/finance/day', { method: 'POST', body: JSON.stringify(currentDay) });
      financeCache[currentDay.date] = currentDay;
      alert('Día guardado');
    } catch (e) { alert(e.message); }
  }

  async function closeDay(canEdit) {
    if (!askPassword()) return;
    currentDay.transferRef = $('finRef').value.trim();
    currentDay.notes = $('finNotes').value.trim();
    currentDay.cash = (currentDay.products||[]).filter(p=>p.formaPago==='efectivo').reduce((s,p)=>s+p.precio*p.qty,0);
    currentDay.transfer = (currentDay.products||[]).filter(p=>p.formaPago==='transferencia').reduce((s,p)=>s+p.precio*p.qty,0);
    currentDay.closed = true;
    try {
      await api('/finance/day', { method: 'POST', body: JSON.stringify(currentDay) });
      financeCache[currentDay.date] = currentDay;
      alert(`Caja cerrada.\nEfectivo: ${fmt(currentDay.cash)}\nTransferencia: ${fmt(currentDay.transfer)}\nTotal: ${fmt(currentDay.cash + currentDay.transfer)}`);
      renderDays();
    } catch (e) { alert(e.message); }
  }

  window.initFinance = initFinance;
})();