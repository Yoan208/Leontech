// ===== PANEL ADMIN: RESEÑAS, ÓRDENES, VISITAS, STATS =====
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const API = (path, opts = {}) => {
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    const t = localStorage.getItem('token');
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch('/api' + path, { ...opts, headers }).then(async r => {
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'Error');
      return data;
    });
  };

  function escapeHtml(s) {
    return (s || '').toString()
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ================= ÓRDENES =================
  function renderOrders() {
    const wrap = $('#ordersContent');
    if (!wrap) return;
    wrap.innerHTML = `
      <div class="flex justify-between items-center mb-3">
        <h3 class="font-semibold">Órdenes de reparación</h3>
        <button id="newOrderBtn" class="btn-primary text-sm">+ Nueva orden</button>
      </div>
      <div class="card overflow-x-auto">
        <table class="w-full text-sm">
          <thead>
            <tr class="text-left text-slate-400 border-b border-white/10">
              <th class="py-2 px-2">Código</th>
              <th class="py-2 px-2">Cliente</th>
              <th class="py-2 px-2">Modelo</th>
              <th class="py-2 px-2">Estado</th>
              <th class="py-2 px-2 text-right">Costo</th>
              <th class="py-2 px-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody id="ordersTable"><tr><td colspan="6" class="text-center text-slate-500 py-4">Cargando…</td></tr></tbody>
        </table>
      </div>
    `;
    $('#newOrderBtn').addEventListener('click', () => orderModal());
    cargarOrders();
  }

  async function cargarOrders() {
    try {
      const list = await API('/orders');
      const tb = $('#ordersTable');
      if (!tb) return;
      tb.innerHTML = list.length === 0
        ? '<tr><td colspan="6" class="text-center text-slate-400 py-6">Sin órdenes</td></tr>'
        : list.map(o => `
          <tr class="border-b border-white/5 hover:bg-white/5">
            <td class="py-2 px-2 font-mono text-xs">${escapeHtml(o.code)}</td>
            <td class="py-2 px-2">${escapeHtml(o.cliente)}</td>
            <td class="py-2 px-2">${escapeHtml(o.modelo)}</td>
            <td class="py-2 px-2"><span class="text-xs px-2 py-0.5 rounded-full bg-brand-500/20 text-brand-300">${escapeHtml(o.estado)}</span></td>
            <td class="py-2 px-2 text-right">${window.LT ? window.LT.money(o.costo) : '$' + (+o.costo).toFixed(2)}</td>
            <td class="py-2 px-2 text-right">
              <button class="text-brand-400 hover:text-brand-300 text-xs mr-2" onclick="editOrder(${o.id})">Editar</button>
              <button class="text-red-400 hover:text-red-300 text-xs" onclick="deleteOrder(${o.id})">Eliminar</button>
            </td>
          </tr>`).join('');
    } catch (err) {
      const tb = $('#ordersTable');
      if (tb) tb.innerHTML = `<tr><td colspan="6" class="text-center text-red-400 py-6">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  window.editOrder = async (id) => {
    try {
      const list = await API('/orders');
      const o = list.find(x => x.id === id);
      if (!o) return;
      orderModal(o);
    } catch {}
  };
  window.deleteOrder = async (id) => {
    if (!confirm('¿Eliminar esta orden?')) return;
    try {
      await API('/orders/' + id, { method: 'DELETE' });
      cargarOrders();
    } catch (err) { alert(err.message); }
  };

  function orderModal(o = null) {
    const isEdit = !!o;
    o = o || { cliente: '', telefono: '', modelo: '', falla: '', costo: 0, estimado: '', estado: 'Recibido' };
    const estados = ['Recibido','En diagnóstico','Reparando','Listo para recoger','Entregado','Cancelado'];
    const html = `
      <h3 class="text-lg font-bold mb-4">${isEdit ? 'Editar' : 'Nueva'} orden de reparación</h3>
      <form id="orderForm" class="space-y-3">
        <div class="grid grid-cols-2 gap-2">
          <div><label class="text-xs text-slate-400 mb-1 block">Cliente</label><input name="cliente" value="${escapeHtml(o.cliente)}" required class="input"></div>
          <div><label class="text-xs text-slate-400 mb-1 block">Teléfono</label><input name="telefono" value="${escapeHtml(o.telefono)}" class="input"></div>
        </div>
        <div><label class="text-xs text-slate-400 mb-1 block">Modelo</label><input name="modelo" value="${escapeHtml(o.modelo)}" required class="input"></div>
        <div><label class="text-xs text-slate-400 mb-1 block">Falla</label><input name="falla" value="${escapeHtml(o.falla)}" class="input"></div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="text-xs text-slate-400 mb-1 block">Costo</label><input name="costo" type="number" min="0" step="0.01" value="${o.costo}" class="input"></div>
          <div><label class="text-xs text-slate-400 mb-1 block">Estimado</label><input name="estimado" value="${escapeHtml(o.estimado)}" class="input" placeholder="Ej: 2 días"></div>
        </div>
        <div><label class="text-xs text-slate-400 mb-1 block">Estado</label>
          <select name="estado" class="input">
            ${estados.map(e => `<option ${o.estado === e ? 'selected' : ''}>${e}</option>`).join('')}
          </select>
        </div>
        <div class="flex gap-2 pt-2">
          <button type="button" onclick="closeModal()" class="btn-secondary flex-1">Cancelar</button>
          <button type="submit" class="btn-primary flex-1">${isEdit ? 'Guardar' : 'Crear'}</button>
        </div>
      </form>
    `;
    if (window.showModal) window.showModal(html);
    $('#orderForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      try {
        if (isEdit) await API('/orders/' + o.id, { method: 'PUT', body: JSON.stringify(data) });
        else await API('/orders', { method: 'POST', body: JSON.stringify(data) });
        window.closeModal && window.closeModal();
        cargarOrders();
      } catch (err) { alert(err.message); }
    });
  }

  // ================= RESEÑAS =================
  function renderReviews() {
    const wrap = $('#reviewsAdminContent');
    if (!wrap) return;
    wrap.innerHTML = `
      <h3 class="font-semibold mb-3">Reseñas de clientes</h3>
      <div id="reviewsAdminList" class="space-y-2">Cargando…</div>
    `;
    cargarReviews();
  }
  async function cargarReviews() {
    const list = $('#reviewsAdminList');
    if (!list) return;
    try {
      const data = await API('/reviews?all=1');
      if (!data.length) {
        list.innerHTML = '<p class="text-sm text-slate-400">Sin reseñas.</p>';
        return;
      }
      list.innerHTML = data.map(r => `
        <div class="p-3 rounded-lg bg-white/5 flex flex-col sm:flex-row sm:items-center gap-2">
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-medium text-sm">${escapeHtml(r.nombre)}</span>
              <span class="text-yellow-400 text-xs">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
              ${r.approved ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">Publicada</span>' : '<span class="text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-300">Pendiente</span>'}
            </div>
            <div class="text-xs text-slate-300 mt-1">${escapeHtml(r.comentario)}</div>
            <div class="text-[10px] text-slate-500 mt-1">${new Date(r.createdAt).toLocaleString('es')}</div>
          </div>
          <div class="flex gap-2 shrink-0">
            ${!r.approved ? `<button class="btn-primary text-xs" onclick="approveReview('${r.id}')">Aprobar</button>` : `<button class="btn-secondary text-xs" onclick="unapproveReview('${r.id}')">Ocultar</button>`}
            <button class="btn-danger text-xs" onclick="deleteReview('${r.id}')">Eliminar</button>
          </div>
        </div>
      `).join('');
    } catch (err) {
      list.innerHTML = `<p class="text-sm text-red-400">${escapeHtml(err.message)}</p>`;
    }
  }
  window.approveReview = async (id) => {
    try { await API('/reviews/' + id, { method: 'PUT', body: JSON.stringify({ approved: true }) }); cargarReviews(); } catch (e) { alert(e.message); }
  };
  window.unapproveReview = async (id) => {
    try { await API('/reviews/' + id, { method: 'PUT', body: JSON.stringify({ approved: false }) }); cargarReviews(); } catch (e) { alert(e.message); }
  };
  window.deleteReview = async (id) => {
    if (!confirm('¿Eliminar esta reseña?')) return;
    try { await API('/reviews/' + id, { method: 'DELETE' }); cargarReviews(); } catch (e) { alert(e.message); }
  };

  // ================= STATS + VISITAS + ACTIVIDAD =================
  let visitsFilter = 'all';

  function renderStats() {
    const wrap = $('#statsAdminContent');
    if (!wrap) return;
    wrap.innerHTML = `
      <h3 class="font-semibold mb-3">Actividad y visitas</h3>
      <div id="statsGridAdmin" class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">Cargando…</div>

      <div class="card !p-4 mb-3">
        <div class="flex items-center justify-between mb-2">
          <h4 class="font-semibold text-sm">Visitas por día (últimos 7 días)</h4>
        </div>
        <div id="visitsChart" class="flex items-end gap-2 h-32"></div>
      </div>

      <div class="card !p-4 mb-3">
        <div class="flex items-center justify-between mb-2">
          <h4 class="font-semibold text-sm">Últimas visitas</h4>
          <div class="flex gap-1">
            <button data-vfilter="today" class="vfilter-btn btn-secondary text-xs ${visitsFilter === 'today' ? 'ring-1 ring-brand-400' : ''}">Hoy</button>
            <button data-vfilter="week" class="vfilter-btn btn-secondary text-xs ${visitsFilter === 'week' ? 'ring-1 ring-brand-400' : ''}">7 días</button>
            <button data-vfilter="all" class="vfilter-btn btn-secondary text-xs ${visitsFilter === 'all' ? 'ring-1 ring-brand-400' : ''}">Todo</button>
          </div>
        </div>
        <div id="visitsList" class="space-y-1 text-xs max-h-80 overflow-y-auto">Cargando…</div>
      </div>

      <div class="card !p-4">
        <h4 class="font-semibold text-sm mb-2">Actividad general (últimas acciones)</h4>
        <div id="activityList" class="space-y-1 text-xs max-h-80 overflow-y-auto">Cargando…</div>
      </div>
    `;
    $$('.vfilter-btn').forEach(b => b.addEventListener('click', () => {
      visitsFilter = b.dataset.vfilter;
      $$('.vfilter-btn').forEach(x => x.classList.toggle('ring-1', x === b));
      $$('.vfilter-btn').forEach(x => x.classList.toggle('ring-brand-400', x === b));
      cargarVisitas();
    }));
    cargarStats();
    cargarVisitas();
    cargarActividad();
  }

  async function cargarStats() {
    const grid = $('#statsGridAdmin');
    const chart = $('#visitsChart');
    if (!grid) return;
    try {
      const s = await API('/stats/overview');
      grid.innerHTML = `
        <div class="stat-card"><div class="stat-value">${s.totalVisits}</div><div class="stat-label">Visitas totales</div></div>
        <div class="stat-card"><div class="stat-value text-brand-300">${s.visitsToday}</div><div class="stat-label">Hoy</div></div>
        <div class="stat-card"><div class="stat-value text-emerald-400">${s.visitsWeek}</div><div class="stat-label">Últimos 7 días</div></div>
        <div class="stat-card"><div class="stat-value text-yellow-400">${s.uniqueVisitors}</div><div class="stat-label">Visitantes únicos</div></div>
        <div class="stat-card"><div class="stat-value">${s.avgRating || 0} ★</div><div class="stat-label">Rating promedio (${s.totalReviews})</div></div>
        <div class="stat-card"><div class="stat-value text-yellow-400">${s.pendingReviews}</div><div class="stat-label">Reseñas pendientes</div></div>
        <div class="stat-card"><div class="stat-value text-brand-300">${s.ordersOpen}</div><div class="stat-label">Órdenes abiertas</div></div>
        <div class="stat-card"><div class="stat-value">${s.visitsToday ? '●' : '○'}</div><div class="stat-label">Estado hoy</div></div>
      `;
      if (chart && Array.isArray(s.perDay)) {
        const max = Math.max(1, ...s.perDay.map(d => d.count));
        chart.innerHTML = s.perDay.map(d => `
          <div class="flex-1 flex flex-col items-center justify-end gap-1">
            <div class="text-[10px] text-slate-400">${d.count}</div>
            <div class="w-full rounded-t bg-brand-500/60" style="height:${Math.round((d.count / max) * 100)}%"></div>
            <div class="text-[9px] text-slate-500">${d.date.slice(5)}</div>
          </div>
        `).join('');
      }
    } catch (err) {
      grid.innerHTML = `<p class="text-sm text-red-400 col-span-full">${escapeHtml(err.message)}</p>`;
    }
  }

  async function cargarVisitas() {
    const list = $('#visitsList');
    if (!list) return;
    try {
      const data = await API('/visits?limit=200');
      let filtered = data;
      const now = new Date();
      if (visitsFilter === 'today') {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        filtered = data.filter(v => new Date(v.createdAt).getTime() >= start);
      } else if (visitsFilter === 'week') {
        const start = Date.now() - 7 * 86400000;
        filtered = data.filter(v => new Date(v.createdAt).getTime() >= start);
      }
      if (!filtered.length) {
        list.innerHTML = '<p class="text-slate-400">Sin visitas en este rango.</p>';
        return;
      }
      list.innerHTML = filtered.map(v => `
        <div class="p-2 rounded bg-white/5 flex flex-col sm:flex-row sm:justify-between gap-1">
          <div class="min-w-0">
            <span class="text-brand-300">${escapeHtml(v.guestName || 'Anónimo')}</span>
            <span class="text-slate-500"> · ${escapeHtml(v.path || '/')}</span>
            ${v.referrer ? `<span class="text-slate-600"> ← ${escapeHtml(v.referrer)}</span>` : ''}
          </div>
          <div class="text-slate-500 whitespace-nowrap">${new Date(v.createdAt).toLocaleString('es')}</div>
        </div>
      `).join('');
    } catch (err) {
      list.innerHTML = `<p class="text-red-400">${escapeHtml(err.message)}</p>`;
    }
  }

  async function cargarActividad() {
    const list = $('#activityList');
    if (!list) return;
    try {
      const data = await API('/audit?limit=50');
      if (!data.length) {
        list.innerHTML = '<p class="text-slate-400">Sin actividad registrada.</p>';
        return;
      }
      list.innerHTML = data.map(a => `
        <div class="p-2 rounded bg-white/5 flex justify-between gap-2">
          <span><b class="text-brand-300">${escapeHtml(a.action)}</b> · ${escapeHtml(a.user?.nombre || '—')}</span>
          <span class="text-slate-500 whitespace-nowrap">${new Date(a.createdAt).toLocaleString('es')}</span>
        </div>
      `).join('');
    } catch (err) {
      list.innerHTML = `<p class="text-red-400">${escapeHtml(err.message)}</p>`;
    }
  }

  // ================= INIT =================
  window.initAdminPanel = function () {
    renderOrders();
    renderReviews();
    renderStats();
  };
})();