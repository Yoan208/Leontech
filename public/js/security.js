/* ===== MÓDULO SEGURIDAD LEONTECH (aditivo) ===== */
(function () {
  const PASS = 'App2028';

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const token = localStorage.getItem('token');
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetch('/api' + path, { ...opts, headers });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Error');
    return data;
  }

  function askPass() { return prompt('Contraseña:') === PASS; }

  window.initSecurity = async function () {
    const root = document.getElementById('securityContent');
    if (!root) return;
    root.innerHTML = `
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="card">
          <h3 class="font-semibold mb-2">Copia local</h3>
          <p class="text-sm text-slate-400 mb-3">Descarga un JSON con todos los datos.</p>
          <button id="secExport" class="btn-primary w-full">Descargar copia</button>
        </div>
        <div class="card">
          <h3 class="font-semibold mb-2">Guardar en base de datos</h3>
          <p class="text-sm text-slate-400 mb-3">Crea una copia dentro de Mongo.</p>
          <button id="secSaveDb" class="btn-primary w-full">Guardar copia en DB</button>
        </div>
        <div class="card">
          <h3 class="font-semibold mb-2">Restaurar desde archivo</h3>
          <p class="text-sm text-slate-400 mb-3">Reemplaza TODO con el JSON subido.</p>
          <input id="secFile" type="file" accept=".json" class="input text-sm mb-2">
          <button id="secRestoreFile" class="btn-danger w-full">Restaurar archivo</button>
        </div>
        <div class="card">
          <h3 class="font-semibold mb-2">Copias en base de datos</h3>
          <div id="secList" class="space-y-2 text-sm"></div>
        </div>
      </div>
    `;

    document.getElementById('secExport').onclick = async () => {
      if (!askPass()) return;
      const data = await api('/backup/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'leantech-backup-' + Date.now() + '.json';
      a.click();
    };

    document.getElementById('secSaveDb').onclick = async () => {
      if (!askPass()) return;
      try {
        await api('/backup/save-db', { method: 'POST' });
        alert('Copia guardada en DB');
        loadList();
      } catch (e) { alert(e.message); }
    };

    document.getElementById('secRestoreFile').onclick = async () => {
      if (!askPass()) return;
      const file = document.getElementById('secFile').files[0];
      if (!file) return alert('Selecciona un archivo');
      if (!confirm('Esto REEMPLAZA todos los datos. ¿Seguro?')) return;
      const text = await file.text();
      try {
        await api('/backup/import', { method: 'POST', body: text });
        alert('Restaurado');
      } catch (e) { alert(e.message); }
    };

    async function loadList() {
      const list = document.getElementById('secList');
      try {
        const items = await api('/backup/list');
        if (!items.length) { list.innerHTML = '<p class="text-slate-500">Sin copias</p>'; return; }
        list.innerHTML = items.map(b => `
          <div class="flex items-center justify-between p-2 bg-white/5 rounded">
            <div><div class="font-medium">${b.name}</div><div class="text-xs text-slate-400">${new Date(b.createdAt).toLocaleString('es')}</div></div>
            <button class="btn-danger text-xs" data-id="${b._id}">Restaurar</button>
          </div>
        `).join('');
        list.querySelectorAll('button[data-id]').forEach(btn => {
          btn.onclick = async () => {
            if (!askPass()) return;
            if (!confirm('Reemplazar TODO con esta copia?')) return;
            try {
              await api('/backup/restore-db/' + btn.dataset.id, { method: 'POST' });
              alert('Restaurado');
            } catch (e) { alert(e.message); }
          };
        });
      } catch (e) {
        list.innerHTML = '<p class="text-red-400 text-sm">' + e.message + '</p>';
      }
    }
    loadList();
  };
})();