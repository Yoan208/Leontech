// ===== PANEL PRIVADO: TRIPLE TOQUE + CONTRASEÑA + GESTIÓN + BACKUP =====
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

  const PRIVATE_PASSWORD = 'BrYan1*';
  let privateUnlocked = false;

  // ===== Fuegos artificiales =====
  function fireworks() {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;inset:0;z-index:9999;pointer-events:none;';
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const particles = [];
    const colors = ['#ff4d4d', '#ffd700', '#4dff88', '#4db8ff', '#ff4dd2', '#ffffff'];
    for (let i = 0; i < 6; i++) {
      const cx = Math.random() * canvas.width;
      const cy = Math.random() * canvas.height * 0.6 + 50;
      const n = 30;
      for (let j = 0; j < n; j++) {
        const angle = (Math.PI * 2 * j) / n;
        const speed = Math.random() * 3 + 1.5;
        particles.push({
          x: cx, y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: colors[Math.floor(Math.random() * colors.length)],
          life: 1,
          decay: Math.random() * 0.015 + 0.01
        });
      }
    }
    function animate() {
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      particles.forEach(p => {
        if (p.life <= 0) return;
        alive = true;
        p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.life -= p.decay;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
      if (alive) requestAnimationFrame(animate);
      else canvas.remove();
    }
    animate();
  }

  // ===== Pedir contraseña =====
  function askPassword() {
    if (privateUnlocked) { openPrivatePanel(); return; }
    const modal = document.createElement('div');
    modal.id = 'privatePassModal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(6px);';
    modal.innerHTML = `
      <div style="background:#121a30;border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:24px;width:min(360px,92vw);box-shadow:0 20px 60px rgba(0,0,0,.5);">
        <h3 style="font-size:18px;font-weight:700;margin-bottom:8px;color:#eef6ff;">Panel Privado</h3>
        <p style="font-size:12px;color:#94a3b8;margin-bottom:14px;">Ingresa la contraseña para acceder.</p>
        <input id="privatePassInput" type="password" placeholder="Contraseña" style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#0a0f1e;color:#eef6ff;font-size:14px;outline:none;margin-bottom:12px;" autocomplete="off">
        <div style="display:flex;gap:8px;">
          <button id="privatePassCancel" style="flex:1;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#cbd5e1;font-size:13px;cursor:pointer;">Cancelar</button>
          <button id="privatePassOk" style="flex:1;padding:10px;border-radius:10px;border:none;background:linear-gradient(135deg,#1b5cf5,#1447e1);color:#fff;font-size:13px;font-weight:600;cursor:pointer;">Entrar</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const input = modal.querySelector('#privatePassInput');
    setTimeout(() => input.focus(), 50);
    function tryLogin() {
      const val = input.value;
      if (val === PRIVATE_PASSWORD) {
        privateUnlocked = true;
        modal.remove();
        openPrivatePanel();
      } else {
        modal.remove();
        fireworks();
        if (window.toast) window.toast('Contraseña incorrecta', 'error');
      }
    }
    modal.querySelector('#privatePassOk').addEventListener('click', tryLogin);
    modal.querySelector('#privatePassCancel').addEventListener('click', () => modal.remove());
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') tryLogin(); });
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
  }

  // ===== Triple toque en el logo =====
  function attachTripleTap() {
    const attach = (el) => {
      if (!el || el.dataset.privateTap === '1') return;
      el.dataset.privateTap = '1';
      el.style.cursor = 'pointer';
      el.style.userSelect = 'none';
      let taps = 0, timer = null;
      el.addEventListener('click', () => {
        if (!localStorage.getItem('token')) return;
        taps++;
        clearTimeout(timer);
        timer = setTimeout(() => { taps = 0; }, 600);
        if (taps >= 3) {
          taps = 0;
          clearTimeout(timer);
          askPassword();
        }
      });
    };
    const tryAttach = () => {
      $$('#logoAdmin, #logoLanding, #userPortalView header .w-10').forEach(attach);
    };
    tryAttach();
    const obs = new MutationObserver(tryAttach);
    obs.observe(document.body, { childList: true, subtree: true });
  }

  // ===== Panel Privado =====
  function openPrivatePanel() {
    if ($('#privatePanel')) return;
    const div = document.createElement('div');
    div.id = 'privatePanel';
    div.style.cssText = 'position:fixed;inset:0;z-index:9500;background:#0a0f1e;overflow-y:auto;padding:0;';
    div.innerHTML = `
      <header style="position:sticky;top:0;z-index:10;background:rgba(10,15,30,.95);border-bottom:1px solid rgba(255,255,255,.08);padding:12px 20px;display:flex;align-items:center;gap:12px;backdrop-filter:blur(10px);">
        <div style="width:40px;height:40px;border-radius:12px;background:#ffffff08;border:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:center;font-size:20px;">🔒</div>
        <div style="flex:1;">
          <div style="font-weight:700;font-size:18px;color:#eef6ff;">Panel Privado</div>
          <div style="font-size:11px;color:#94a3b8;">Inventario reservado</div>
        </div>
        <button id="privateClose" style="padding:8px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#cbd5e1;font-size:13px;cursor:pointer;">Cerrar</button>
      </header>
      <div style="max-width:1200px;margin:0 auto;padding:20px;">
        <div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap;">
          <button class="priv-cat" data-cat="Pantallas" style="padding:8px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#121a30;color:#eef6ff;font-size:13px;cursor:pointer;">Pantallas</button>
          <button class="priv-cat" data-cat="Cover" style="padding:8px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#121a30;color:#eef6ff;font-size:13px;cursor:pointer;">Covers</button>
          <button class="priv-cat" data-cat="Baterias" style="padding:8px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#121a30;color:#eef6ff;font-size:13px;cursor:pointer;">Baterías</button>
          <button class="priv-cat" data-cat="Accesorios" style="padding:8px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#121a30;color:#eef6ff;font-size:13px;cursor:pointer;">Accesorios</button>
          <button class="priv-cat" data-cat="Micas" style="padding:8px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#121a30;color:#eef6ff;font-size:13px;cursor:pointer;">Micas</button>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
          <input id="privSearch" placeholder="🔍 Buscar..." style="flex:1;min-width:200px;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#121a30;color:#eef6ff;font-size:13px;outline:none;">
          <button id="privAdd" style="padding:10px 16px;border-radius:10px;border:none;background:linear-gradient(135deg,#1b5cf5,#1447e1);color:#fff;font-size:13px;font-weight:600;cursor:pointer;">+ Agregar</button>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap;padding:12px;border-radius:12px;background:#121a30;border:1px solid rgba(255,255,255,.08);">
          <div style="font-size:12px;color:#94a3b8;width:100%;margin-bottom:4px;">Copia de seguridad</div>
          <button id="privBackupLocal" style="padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#8ec2ff;font-size:12px;cursor:pointer;">⬇️ Descargar backup local</button>
          <button id="privBackupCloud" style="padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#4dff88;font-size:12px;cursor:pointer;">☁️ Guardar en la nube</button>
          <input type="file" id="privBackupFile" accept=".json" style="display:none;">
          <button id="privBackupImport" style="padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#ffd700;font-size:12px;cursor:pointer;">⬆️ Importar backup local</button>
          <button id="privBackupList" style="padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#cbd5e1;font-size:12px;cursor:pointer;">📋 Ver copias en la nube</button>
        </div>
        <div id="privBackupListWrap" style="display:none;margin-bottom:16px;"></div>
        <div id="privList" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;"></div>
      </div>
    `;
    document.body.appendChild(div);

    let currentCat = 'Pantallas';
    let products = [];

    async function loadProducts() {
      try {
        products = await API('/private/products');
        render();
      } catch (err) {
        $('#privList').innerHTML = `<p style="color:#ef4444;font-size:13px;">${err.message}</p>`;
      }
    }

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
        <rect width="300" height="200" fill="${c.bg}"/>
        <circle cx="150" cy="90" r="46" fill="${c.fg}" opacity="0.12"/>
        <text x="150" y="105" font-size="52" text-anchor="middle">${c.icon}</text>
        <text x="150" y="165" font-size="16" fill="${c.fg}" text-anchor="middle" font-family="Inter,sans-serif" font-weight="600">${c.label}</text>
      </svg>`;
      return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    }

    function render() {
      const q = ($('#privSearch').value || '').toLowerCase().trim();
      const list = products.filter(p => p.categoria === currentCat)
        .filter(p => !q || p.nombre.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
      const wrap = $('#privList');
      if (!list.length) {
        wrap.innerHTML = '<p style="color:#94a3b8;font-size:13px;grid-column:1/-1;">Sin productos en esta categoría.</p>';
        return;
      }
      wrap.innerHTML = list.map(p => `
        <div style="background:#121a30;border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:12px;">
          <img src="${categoryImage(p.categoria)}" data-priv-pid="${p.id}" alt="" style="width:100%;height:120px;object-fit:cover;border-radius:8px;margin-bottom:8px;background:#0a0f1e;">
          <div style="font-size:13px;font-weight:600;color:#eef6ff;margin-bottom:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${p.nombre}</div>
          <div style="font-size:10px;color:#94a3b8;margin-bottom:6px;">${p.sku}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div style="font-size:16px;font-weight:700;color:#8ec2ff;">${window.LT ? window.LT.money(p.precio) : '$' + (+p.precio).toFixed(2)}</div>
            <div style="font-size:11px;color:#94a3b8;">${p.stock} u.</div>
          </div>
          <div style="display:flex;gap:6px;margin-top:8px;">
            <button class="priv-edit" data-id="${p.id}" style="flex:1;padding:6px;border-radius:8px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#8ec2ff;font-size:11px;cursor:pointer;">Editar</button>
            <button class="priv-del" data-id="${p.id}" style="flex:1;padding:6px;border-radius:8px;border:1px solid rgba(239,68,68,.3);background:transparent;color:#ef4444;font-size:11px;cursor:pointer;">Eliminar</button>
          </div>
        </div>
      `).join('');

      list.forEach(p => {
        if (p.tieneFoto) {
          API('/private/product/' + p.id + '/photo').then(d => {
            if (d.foto) {
              const img = wrap.querySelector(`img[data-priv-pid="${p.id}"]`);
              if (img) img.src = d.foto;
            }
          }).catch(() => {});
        }
      });

      wrap.querySelectorAll('.priv-edit').forEach(b => b.addEventListener('click', () => {
        const prod = products.find(x => x.id === b.dataset.id);
        if (prod) editModal(prod);
      }));
      wrap.querySelectorAll('.priv-del').forEach(b => b.addEventListener('click', async () => {
        if (!confirm('¿Eliminar este producto?')) return;
        try { await API('/private/products/' + b.dataset.id, { method: 'DELETE' }); await loadProducts(); }
        catch (err) { alert(err.message); }
      }));
    }

    function compressImage(file, maxWidth = 600, quality = 0.55) {
      return new Promise((resolve, reject) => {
        if (!file) return resolve('');
        if (!file.type.startsWith('image/')) return reject(new Error('No es imagen'));
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const scale = Math.min(1, maxWidth / img.width);
            const w = Math.round(img.width * scale);
            const h = Math.round(img.height * scale);
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', quality));
          };
          img.onerror = () => reject(new Error('No se pudo leer'));
          img.src = reader.result;
        };
        reader.onerror = () => reject(new Error('Error al leer'));
        reader.readAsDataURL(file);
      });
    }

    function editModal(prod = null) {
      const isEdit = !!prod;
      const p = prod || { sku: '', nombre: '', categoria: currentCat, costo: 0, precio: 0, stock: 0, stockMin: 2, caja: '', foto: '' };
      const m = document.createElement('div');
      m.style.cssText = 'position:fixed;inset:0;z-index:9600;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px;';
      m.innerHTML = `
        <div style="background:#121a30;border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:20px;width:min(420px,92vw);max-height:90vh;overflow-y:auto;">
          <h3 style="font-size:16px;font-weight:700;color:#eef6ff;margin-bottom:12px;">${isEdit ? 'Editar' : 'Agregar'} producto privado</h3>
          <form id="privForm" style="display:flex;flex-direction:column;gap:10px;">
            <input name="nombre" value="${p.nombre}" required placeholder="Nombre" style="padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#0a0f1e;color:#eef6ff;font-size:13px;">
            <input name="sku" value="${p.sku}" required placeholder="SKU" style="padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#0a0f1e;color:#eef6ff;font-size:13px;">
            <select name="categoria" style="padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#0a0f1e;color:#eef6ff;font-size:13px;">
              ${['Pantallas','Cover','Baterias','Accesorios','Micas'].map(c => `<option ${p.categoria === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <input name="costo" type="number" min="0" step="0.01" value="${p.costo}" placeholder="Costo" style="padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#0a0f1e;color:#eef6ff;font-size:13px;">
              <input name="precio" type="number" min="0" step="0.01" value="${p.precio}" placeholder="Precio" style="padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#0a0f1e;color:#eef6ff;font-size:13px;">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <input name="stock" type="number" min="0" step="1" value="${p.stock}" placeholder="Stock" style="padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#0a0f1e;color:#eef6ff;font-size:13px;">
              <input name="stockMin" type="number" min="0" step="1" value="${p.stockMin}" placeholder="Stock mín." style="padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#0a0f1e;color:#eef6ff;font-size:13px;">
            </div>
            <input name="caja" value="${p.caja || ''}" placeholder="Caja" style="padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:#0a0f1e;color:#eef6ff;font-size:13px;">
            <input id="privFoto" type="file" accept="image/*" style="color:#cbd5e1;font-size:12px;">
            <div style="display:flex;gap:8px;margin-top:6px;">
              <button type="button" id="privCancel" style="flex:1;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:transparent;color:#cbd5e1;font-size:13px;cursor:pointer;">Cancelar</button>
              <button type="submit" style="flex:1;padding:10px;border-radius:10px;border:none;background:linear-gradient(135deg,#1b5cf5,#1447e1);color:#fff;font-size:13px;font-weight:600;cursor:pointer;">Guardar</button>
            </div>
          </form>
        </div>
      `;
      document.body.appendChild(m);

      let nuevaFoto = p.foto || '';
      m.querySelector('#privFoto').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try { nuevaFoto = await compressImage(file); } catch (err) { alert(err.message); }
      });
      m.querySelector('#privCancel').addEventListener('click', () => m.remove());
      m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
      m.querySelector('#privForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const data = {
          nombre: fd.get('nombre'), sku: fd.get('sku'), categoria: fd.get('categoria'),
          costo: +fd.get('costo') || 0, precio: +fd.get('precio') || 0,
          stock: +fd.get('stock') || 0, stockMin: +fd.get('stockMin') || 2,
          caja: fd.get('caja') || '', foto: nuevaFoto
        };
        try {
          if (isEdit) await API('/private/products/' + p.id, { method: 'PUT', body: JSON.stringify(data) });
          else await API('/private/products', { method: 'POST', body: JSON.stringify(data) });
          m.remove();
          await loadProducts();
        } catch (err) { alert(err.message); }
      });
    }

    // ===== Backup =====
    $('#privBackupLocal').addEventListener('click', async () => {
      try {
        const data = await API('/private/backup/export');
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'leontech-privado-' + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) { alert(err.message); }
    });

    $('#privBackupCloud').addEventListener('click', async () => {
      try {
        const r = await API('/private/backup/save', { method: 'POST' });
        alert('Copia guardada en la nube: ' + r.name);
      } catch (err) { alert(err.message); }
    });

    $('#privBackupImport').addEventListener('click', () => $('#privBackupFile').click());
    $('#privBackupFile').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!confirm('¿Reemplazar el inventario privado actual con este backup?')) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        await API('/private/backup/import', { method: 'POST', body: JSON.stringify(data) });
        await loadProducts();
        alert('Backup importado');
      } catch (err) { alert(err.message); }
      e.target.value = '';
    });

    $('#privBackupList').addEventListener('click', async () => {
      const wrap = $('#privBackupListWrap');
      if (wrap.style.display === 'block') { wrap.style.display = 'none'; return; }
      try {
        const list = await API('/private/backup/list');
        wrap.style.display = 'block';
        if (!list.length) {
          wrap.innerHTML = '<p style="color:#94a3b8;font-size:12px;">No hay copias en la nube.</p>';
          return;
        }
        wrap.innerHTML = `
          <div style="background:#121a30;border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:12px;">
            <div style="font-size:12px;color:#94a3b8;margin-bottom:8px;">Copias en la nube</div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${list.map(b => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px;border-radius:8px;background:#0a0f1e;">
                  <div style="min-width:0;">
                    <div style="font-size:12px;color:#eef6ff;">${b.name}</div>
                    <div style="font-size:10px;color:#94a3b8;">${new Date(b.createdAt).toLocaleString('es')}</div>
                  </div>
                  <div style="display:flex;gap:6px;">
                    <button class="priv-restore" data-id="${b._id}" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(77,255,136,.3);background:transparent;color:#4dff88;font-size:11px;cursor:pointer;">Restaurar</button>
                    <button class="priv-del-backup" data-id="${b._id}" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(239,68,68,.3);background:transparent;color:#ef4444;font-size:11px;cursor:pointer;">Eliminar</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
        wrap.querySelectorAll('.priv-restore').forEach(btn => btn.addEventListener('click', async () => {
          if (!confirm('¿Restaurar esta copia? Se reemplazará el inventario privado actual.')) return;
          try { await API('/private/backup/restore/' + btn.dataset.id, { method: 'POST' }); await loadProducts(); alert('Restaurado'); }
          catch (err) { alert(err.message); }
        }));
        wrap.querySelectorAll('.priv-del-backup').forEach(btn => btn.addEventListener('click', async () => {
          if (!confirm('¿Eliminar esta copia de la nube?')) return;
          try { await API('/private/backup/' + btn.dataset.id, { method: 'DELETE' }); $('#privBackupList').click(); }
          catch (err) { alert(err.message); }
        }));
      } catch (err) { alert(err.message); }
    });

    // ===== Categorías =====
    div.querySelectorAll('.priv-cat').forEach(b => b.addEventListener('click', () => {
      currentCat = b.dataset.cat;
      div.querySelectorAll('.priv-cat').forEach(x => x.style.background = '#121a30');
      b.style.background = '#1b5cf5';
      render();
    }));
    div.querySelector('.priv-cat').style.background = '#1b5cf5';

    $('#privSearch').addEventListener('input', render);
    $('#privAdd').addEventListener('click', () => editModal());
    $('#privateClose').addEventListener('click', () => {
  privateUnlocked = false;
  div.remove();
});

    loadProducts();
  }

  // ===== Init =====
  function init() {
    attachTripleTap();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();