// ===== ASISTENTE DE REPARACIÓN + SELECTOR DE MODELO + ESTADO + RESEÑAS =====
(function () {
  const $ = (s) => document.querySelector(s);
  const C = window.LEONTECH_CONFIG || {};
  const track = (a, d) => window.LT_TRACK && window.LT_TRACK.activity(a, d);

  // ---------- ASISTENTE 3 PASOS ----------
  function injectAssistant() {
    const landing = $('#landingView');
    if (!landing || $('#assistantBox')) return;
    const hero = landing.querySelector('section');
    if (!hero) return;

    const box = document.createElement('section');
    box.id = 'assistantBox';
    box.className = 'max-w-3xl mx-auto px-4 md:px-8 pb-12';
    box.innerHTML = `
      <div class="card !p-5">
        <div class="flex items-center gap-2 mb-3">
          <span class="text-2xl">🛠️</span>
          <h3 class="font-bold text-lg">¿Qué necesitas reparar?</h3>
        </div>
        <div id="asstSteps"></div>
      </div>
    `;
    hero.parentNode.insertBefore(box, hero.nextSibling);

    const steps = $('#asstSteps');
    let state = { paso: 1, falla: '', modelo: '' };

    const fallas = [
      { id: 'pantalla', label: 'Pantalla rota', icon: '📱' },
      { id: 'bateria', label: 'Batería dura poco', icon: '🔋' },
      { id: 'carga', label: 'No carga', icon: '🔌' },
      { id: 'otro', label: 'Otro', icon: '❓' }
    ];

    function render() {
      if (state.paso === 1) {
        steps.innerHTML = `
          <p class="text-sm text-slate-400 mb-3">Paso 1 de 3 · Elige el problema</p>
          <div class="grid grid-cols-2 md:grid-cols-4 gap-2">
            ${fallas.map(f => `
              <button data-falla="${f.id}" class="asst-falla card !p-3 text-center hover:border-brand-500/40 transition">
                <div class="text-2xl mb-1">${f.icon}</div>
                <div class="text-xs font-medium">${f.label}</div>
              </button>
            `).join('')}
          </div>
        `;
        steps.querySelectorAll('.asst-falla').forEach(b => b.addEventListener('click', () => {
          state.falla = b.dataset.falla;
          state.paso = 2;
          track('assistant_falla', state.falla);
          render();
        }));
      } else if (state.paso === 2) {
        steps.innerHTML = `
          <p class="text-sm text-slate-400 mb-3">Paso 2 de 3 · ¿Qué modelo?</p>
          <div class="flex gap-2">
            <input id="asstModelo" class="input flex-1" placeholder="Ej: iPhone 14, Samsung A53..." autocomplete="off">
            <button id="asstNext" class="btn-primary">Siguiente</button>
          </div>
          <p class="text-xs text-slate-500 mt-2">Si no sabes el modelo, escríbelo aproximado y te ayudamos.</p>
        `;
        const inp = $('#asstModelo');
        inp.focus();
        const go = () => {
          state.modelo = inp.value.trim();
          if (!state.modelo) return;
          state.paso = 3;
          track('assistant_modelo', state.modelo);
          render();
          buscarProductos();
        };
        $('#asstNext').addEventListener('click', go);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      } else {
        steps.innerHTML = `
          <p class="text-sm text-slate-400 mb-3">Paso 3 de 3 · Resultado</p>
          <div id="asstResult" class="space-y-2">Buscando productos…</div>
          <div class="flex gap-2 mt-3">
            <button id="asstReset" class="btn-secondary text-sm">Volver a empezar</button>
          </div>
        `;
        $('#asstReset').addEventListener('click', () => {
          state = { paso: 1, falla: '', modelo: '' };
          render();
        });
      }
    }

    async function buscarProductos() {
      const resEl = $('#asstResult');
      if (!resEl) return;
      try {
        const q = state.modelo;
        const res = await fetch('/api/catalog/search?q=' + encodeURIComponent(q));
        const list = res.ok ? await res.json() : [];
        if (!list.length) {
          resEl.innerHTML = `
            <p class="text-sm text-slate-400">No encontramos repuestos para <b>${q}</b> ahora mismo.</p>
            <a href="${window.LT ? window.LT.waLink('Hola, necesito reparar: ' + state.falla + ' de ' + q) : '#'}"
               target="_blank" class="btn-primary inline-block mt-2">Consultar por WhatsApp</a>
          `;
          return;
        }
        const top = list.slice(0, 4);
        resEl.innerHTML = `
          <p class="text-sm text-slate-300 mb-2">Encontramos esto para <b>${q}</b>:</p>
          <div class="grid grid-cols-2 md:grid-cols-4 gap-2">
            ${top.map(p => `
              <div class="card !p-2">
                <div class="text-xs font-semibold truncate">${p.nombre}</div>
                <div class="text-sm font-bold text-brand-300">${(window.LT ? window.LT.money(p.precio) : '$' + (+p.precio).toFixed(2))}</div>
                <div class="text-[10px] text-slate-400">${p.stock} u. · ${p.categoria}</div>
              </div>
            `).join('')}
          </div>
          <a href="${window.LT ? window.LT.waLink('Hola, quiero reparar: ' + state.falla + ' de ' + q) : '#'}"
             target="_blank" class="btn-primary inline-block mt-3">Escribir por WhatsApp</a>
        `;
      } catch {
        resEl.innerHTML = '<p class="text-sm text-red-400">No se pudo buscar. Intenta de nuevo.</p>';
      }
    }

    render();
  }

  // ---------- SELECTOR VISUAL DE MODELOS EN EL PORTAL ----------
  function injectModelSelector() {
    const portal = $('#userPortalView');
    if (!portal || $('#modelSelector')) return;
    const searchCard = portal.querySelector('.card');
    if (!searchCard) return;

    const marcas = [
      { nombre: 'iPhone', icon: '📱', modelos: ['iPhone 11','iPhone 12','iPhone 13','iPhone 14','iPhone 15'] },
      { nombre: 'Samsung', icon: '📲', modelos: ['A53','A54','S23','S24','Note 20'] },
      { nombre: 'Xiaomi', icon: '📳', modelos: ['Redmi 9A','Redmi Note 8','Redmi Note 9','Redmi 12'] },
      { nombre: 'Motorola', icon: '📴', modelos: ['Moto G8','Moto G9','Moto E7'] }
    ];

    const box = document.createElement('div');
    box.id = 'modelSelector';
    box.className = 'card';
    box.innerHTML = `
      <h3 class="font-semibold mb-2">¿Qué modelo tienes?</h3>
      <div id="marcasGrid" class="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
        ${marcas.map(m => `
          <button data-marca="${m.nombre}" class="marca-btn card !p-2 text-center hover:border-brand-500/40 transition">
            <div class="text-2xl mb-1">${m.icon}</div>
            <div class="text-xs font-medium">${m.nombre}</div>
          </button>
        `).join('')}
      </div>
      <div id="modelosGrid" class="hidden flex flex-wrap gap-2"></div>
    `;
    searchCard.parentNode.insertBefore(box, searchCard);

    const modelosGrid = $('#modelosGrid');
    box.querySelectorAll('.marca-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const marca = marcas.find(m => m.nombre === btn.dataset.marca);
        if (!marca) return;
        track('selector_marca', marca.nombre);
        modelosGrid.classList.remove('hidden');
        modelosGrid.innerHTML = marca.modelos.map(mod => `
          <button data-modelo="${mod}" class="modelo-btn text-xs px-3 py-1.5 rounded-full bg-brand-500/20 text-brand-300 hover:bg-brand-500/30">${mod}</button>
        `).join('');
        modelosGrid.querySelectorAll('.modelo-btn').forEach(mb => {
          mb.addEventListener('click', () => {
            const inp = $('#portalSearch');
            if (inp) {
              inp.value = mb.dataset.modelo;
              inp.dispatchEvent(new Event('input'));
            }
            track('selector_modelo', mb.dataset.modelo);
          });
        });
      });
    });
  }

  // ---------- ESTADO DE REPARACIÓN ----------
  function injectStatusBox() {
    const landing = $('#landingView');
    if (!landing || $('#statusBox')) return;
    const footer = landing.querySelector('footer');
    if (!footer) return;
    const box = document.createElement('section');
    box.id = 'statusBox';
    box.className = 'max-w-3xl mx-auto px-4 md:px-8 pb-8';
    box.innerHTML = `
      <div class="card !p-5">
        <div class="flex items-center gap-2 mb-3">
          <span class="text-2xl">📦</span>
          <h3 class="font-bold text-lg">Estado de tu reparación</h3>
        </div>
        <div class="flex flex-col sm:flex-row gap-2">
          <input id="statusCode" class="input flex-1" placeholder="Código de orden (ej: LT-2026-0001)">
          <button id="statusBtn" class="btn-primary">Consultar</button>
        </div>
        <div id="statusResult" class="mt-3 text-sm"></div>
      </div>
    `;
    footer.parentNode.insertBefore(box, footer);

    const btn = $('#statusBtn');
    const inp = $('#statusCode');
    const result = $('#statusResult');

    async function consultar() {
      const code = inp.value.trim().toUpperCase();
      if (!code) return;
      result.innerHTML = '<p class="text-slate-400">Consultando…</p>';
      try {
        const res = await fetch('/api/orders/status/' + encodeURIComponent(code));
        const data = await res.json();
        if (!res.ok) {
          result.innerHTML = `<p class="text-red-400">${data.error || 'No encontrada'}</p>`;
          return;
        }
        track('status_lookup', code);
        result.innerHTML = `
          <div class="p-3 rounded-lg bg-white/5 space-y-1">
            <div class="flex justify-between"><span class="text-slate-400">Orden</span><span class="font-mono">${data.code}</span></div>
            <div class="flex justify-between"><span class="text-slate-400">Cliente</span><span>${data.cliente}</span></div>
            <div class="flex justify-between"><span class="text-slate-400">Modelo</span><span>${data.modelo}</span></div>
            <div class="flex justify-between"><span class="text-slate-400">Estado</span><span class="font-semibold text-brand-300">${data.estado}</span></div>
            <div class="flex justify-between"><span class="text-slate-400">Costo</span><span>${window.LT ? window.LT.money(data.costo) : '$' + (+data.costo).toFixed(2)}</span></div>
            ${data.estimado ? `<div class="flex justify-between"><span class="text-slate-400">Estimado</span><span>${data.estimado}</span></div>` : ''}
          </div>
        `;
      } catch {
        result.innerHTML = '<p class="text-red-400">Error de conexión</p>';
      }
    }
    btn.addEventListener('click', consultar);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') consultar(); });
  }

  // ---------- RESEÑAS EN LA LANDING ----------
  function injectReviews() {
    const landing = $('#landingView');
    if (!landing || $('#reviewsBox')) return;
    const footer = landing.querySelector('footer');
    if (!footer) return;

    const box = document.createElement('section');
    box.id = 'reviewsBox';
    box.className = 'max-w-4xl mx-auto px-4 md:px-8 pb-12';
    box.innerHTML = `
      <div class="card !p-5">
        <div class="flex items-center justify-between mb-3">
          <div class="flex items-center gap-2">
            <span class="text-2xl">⭐</span>
            <h3 class="font-bold text-lg">Opiniones de clientes</h3>
          </div>
          <button id="openReviewForm" class="btn-secondary text-sm">Dejar opinión</button>
        </div>
        <div id="reviewsList" class="space-y-2 mb-4">Cargando…</div>
        <div id="reviewFormWrap" class="hidden border-t border-white/10 pt-3 space-y-2">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input id="revNombre" class="input" placeholder="Tu nombre" value="">
            <select id="revRating" class="input">
              <option value="5">⭐⭐⭐⭐⭐ Excelente</option>
              <option value="4">⭐⭐⭐⭐ Muy bueno</option>
              <option value="3">⭐⭐⭐ Bueno</option>
              <option value="2">⭐⭐ Regular</option>
              <option value="1">⭐ Malo</option>
            </select>
          </div>
          <textarea id="revComentario" class="input" rows="2" placeholder="Cuéntanos tu experiencia…"></textarea>
          <div class="flex gap-2">
            <button id="sendReview" class="btn-primary text-sm">Enviar</button>
            <button id="cancelReview" class="btn-secondary text-sm">Cancelar</button>
          </div>
          <p id="revMsg" class="text-xs hidden"></p>
        </div>
      </div>
    `;
    footer.parentNode.insertBefore(box, footer);

    async function cargar() {
      const list = $('#reviewsList');
      try {
        const res = await fetch('/api/reviews');
        const data = res.ok ? await res.json() : [];
        if (!data.length) {
          list.innerHTML = '<p class="text-sm text-slate-400">Aún no hay opiniones. ¡Sé el primero!</p>';
          return;
        }
        list.innerHTML = data.slice(0, 6).map(r => `
          <div class="p-3 rounded-lg bg-white/5">
            <div class="flex justify-between">
              <div class="font-medium text-sm">${r.nombre}</div>
              <div class="text-yellow-400 text-sm">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>
            </div>
            <div class="text-xs text-slate-300 mt-1">${r.comentario}</div>
            <div class="text-[10px] text-slate-500 mt-1">${new Date(r.createdAt).toLocaleDateString('es')}</div>
          </div>
        `).join('');
      } catch {
        list.innerHTML = '<p class="text-sm text-red-400">No se pudieron cargar las opiniones.</p>';
      }
    }
    cargar();

    const formWrap = $('#reviewFormWrap');
    $('#openReviewForm').addEventListener('click', () => {
      formWrap.classList.toggle('hidden');
      const n = $('#revNombre');
      if (n && !n.value) n.value = localStorage.getItem('guestName') || '';
    });
    $('#cancelReview').addEventListener('click', () => formWrap.classList.add('hidden'));
    $('#sendReview').addEventListener('click', async () => {
      const nombre = $('#revNombre').value.trim() || 'Cliente';
      const rating = +$('#revRating').value || 5;
      const comentario = $('#revComentario').value.trim();
      const msg = $('#revMsg');
      if (comentario.length < 3) {
        msg.textContent = 'Escribe un comentario válido';
        msg.className = 'text-xs mt-2 text-red-400';
        msg.classList.remove('hidden');
        return;
      }
      try {
        const res = await fetch('/api/reviews', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nombre, rating, comentario, visitorId: window.LT_VISITOR_ID || 'anon' })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error');
        msg.textContent = '✅ ¡Gracias! Tu opinión será revisada y publicada.';
        msg.className = 'text-xs mt-2 text-emerald-400';
        msg.classList.remove('hidden');
        $('#revComentario').value = '';
        track('review_sent', rating + '★');
      } catch (err) {
        msg.textContent = '❌ ' + err.message;
        msg.className = 'text-xs mt-2 text-red-400';
        msg.classList.remove('hidden');
      }
    });
  }

  // ---------- INIT ----------
  function init() {
    setTimeout(injectAssistant, 400);
    setTimeout(injectModelSelector, 500);
    setTimeout(injectStatusBox, 600);
    setTimeout(injectReviews, 700);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();