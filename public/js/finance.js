/* ===== FINANZAS LEONTECH v8 · tabla editable ===== */
console.log('[finance.js] v8 cargado');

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
  let canEditDay = false;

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
    const root = $('financeContent');
    if (!root) return;
    try {
      const res = await fetch('/finance.html');
      root.innerHTML = await res.text();
    } catch (e) {
      root.innerHTML = '<p style="color:#f87171">No se pudo cargar finance.html</p>';
      return;
    }
    showView('years');
    bindYears();
    try { inventory = await api('/products'); } catch { inventory = []; }
  }

  function showView(name) {
    ['years','months','days','day'].forEach(v => {
      const el = $('view' + v.charAt(0).toUpperCase() + v.slice(1));
      if (el) el.classList.toggle('hidden', v !== name);
    });
  }

  function bindYears() {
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

  /* ===== DÍA (TABLA EDITABLE) ===== */
  async function openDay(dateKey) {
    showView('day');
    const d = new Date(dateKey + 'T00:00:00');
    const future = isFuture(d);
    currentDay = financeCache[dateKey] || { date: dateKey, products: [], cash: 0, transfer: 0, transferRef: '', notes: '', closed: false };
    canEditDay = !currentDay.closed;

    $('dayTitle').textContent = d.toLocaleDateString('es', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
    $('dayBadge').textContent = currentDay.closed ? 'Cerrado' : (future ? 'Futuro' : 'Pasado/Hoy');
    $('finRef').value = currentDay.transferRef || '';
    $('finNotes').value = currentDay.notes || '';
    $('finRef').disabled = !canEditDay;
    $('finNotes').disabled = !canEditDay;

    renderRows();
    updateTotals();

    const addBtn = $('addSale');
    const saveBtn = $('saveDay');
    const closeBtn = $('closeDay');

    if (addBtn) {
      addBtn.style.display = canEditDay ? '' : 'none';
      addBtn.onclick = () => {
        if (!future && !askPassword()) return;
        addEmptyRow();
      };
    }
    if (saveBtn) {
      saveBtn.style.display = canEditDay ? '' : 'none';
      saveBtn.onclick = () => {
        if (!future && !askPassword()) return;
        saveDay();
      };
    }
    if (closeBtn) {
      closeBtn.style.display = (!currentDay.closed && !future) ? '' : 'none';
      closeBtn.onclick = () => closeDay();
    }
  }

  function renderRows() {
    const tbody = $('dayRows');
    if (!currentDay.products || !currentDay.products.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="ta-c" style="color:#94a3b8">Sin operaciones. Pulsa "+ Agregar fila".</td></tr>';
      return;
    }
    tbody.innerHTML = currentDay.products.map((p, i) => `
      <tr data-index="${i}">
        <td><input class="fin-cell-input" data-field="nombre" value="${p.nombre || ''}" ${canEditDay ? '' : 'disabled'}></td>
        <td><input class="fin-cell-input ta-r" type="number" step="0.01" data-field="costo" value="${p.costo || 0}" ${canEditDay ? '' : 'disabled'}></td>
        <td><input class="fin-cell-input ta-r" type="number" step="0.01" data-field="precio" value="${p.precio || 0}" ${canEditDay ? '' : 'disabled'}></td>
        <td><input class="fin-cell-input ta-c" type="number" step="1" data-field="qty" value="${p.qty || 1}" ${canEditDay ? '' : 'disabled'}></td>
        <td class="ta-c">
          <label class="fin-check"><input type="checkbox" data-field="usaTrans" ${p.usaTrans ? 'checked' : ''} ${canEditDay ? '' : 'disabled'}>
          <input class="fin-cell-input ta-r fin-monto" type="number" step="0.01" data-field="montoTrans" value="${p.montoTrans || 0}" ${canEditDay && p.usaTrans ? '' : 'disabled'}></label>
        </td>
        <td class="ta-c">
          <label class="fin-check"><input type="checkbox" data-field="usaEfectivo" ${p.usaEfectivo ? 'checked' : ''} ${canEditDay ? '' : 'disabled'}>
          <input class="fin-cell-input ta-r fin-monto" type="number" step="0.01" data-field="montoEfectivo" value="${p.montoEfectivo || 0}" ${canEditDay && p.usaEfectivo ? '' : 'disabled'}></label>
        </td>
        <td><input class="fin-cell-input" data-field="nota" value="${p.nota || ''}" ${canEditDay ? '' : 'disabled'}></td>
        <td class="ta-r">${canEditDay ? `<button class="fin-btn fin-btn-danger" data-del="${i}">✕</button>` : ''}</td>
      </tr>
    `).join('');

    // Enlazar cambios de inputs
    tbody.querySelectorAll('input[data-field]').forEach(inp => {
      inp.oninput = (e) => {
        const tr = e.target.closest('tr');
        const i = +tr.dataset.index;
        const field = e.target.dataset.field;
        const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
        currentDay.products[i][field] = (field.startsWith('monto') || field === 'costo' || field === 'precio' || field === 'qty')
          ? (+val || 0)
          : val;
        if (field === 'usaTrans' || field === 'usaEfectivo') {
          renderRows();
        }
        updateTotals();
      };
    });

    tbody.querySelectorAll('button[data-del]').forEach(btn => {
      btn.onclick = () => {
        const i = +btn.dataset.del;
        currentDay.products.splice(i, 1);
        renderRows();
        updateTotals();
      };
    });
  }

  function addEmptyRow() {
    currentDay.products = currentDay.products || [];
    currentDay.products.push({
      nombre: '', costo: 0, precio: 0, qty: 1,
      usaTrans: false, montoTrans: 0,
      usaEfectivo: true, montoEfectivo: 0,
      nota: ''
    });
    renderRows();
    updateTotals();
  }

  function updateTotals() {
    const prods = currentDay.products || [];
    const cash = prods.filter(p => p.usaEfectivo).reduce((s, p) => s + (+p.montoEfectivo || 0), 0);
    const trans = prods.filter(p => p.usaTrans).reduce((s, p) => s + (+p.montoTrans || 0), 0);
    $('totalCash').textContent = fmt(cash);
    $('totalTrans').textContent = fmt(trans);
    $('totalAll').textContent = fmt(cash + trans);
    currentDay.cash = cash;
    currentDay.transfer = trans;
  }

  async function saveDay() {
    currentDay.transferRef = $('finRef').value.trim();
    currentDay.notes = $('finNotes').value.trim();
    updateTotals();
    try {
      await api('/finance/day', { method: 'POST', body: JSON.stringify(currentDay) });
      financeCache[currentDay.date] = currentDay;
      alert('Día guardado');
    } catch (e) { alert(e.message); }
  }

  async function closeDay() {
    if (!askPassword()) return;
    currentDay.transferRef = $('finRef').value.trim();
    currentDay.notes = $('finNotes').value.trim();
    updateTotals();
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