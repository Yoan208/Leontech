// ===== LANDING INTERACTIVA =====
(function () {
  if (window.__landingLoaded) return;
  window.__landingLoaded = true;

  const $ = (s) => document.querySelector(s);
  const fmt = (n) => '$' + (+n || 0).toFixed(2);

  function productImage(p) {
    if (p && p.foto) return p.foto;
    // fallback SVG por categoría
    const map = {
      Cover: { bg:'#1b2540', fg:'#337bff', icon:'📱', label:'Cover' },
      Pantallas: { bg:'#121a30', fg:'#8ec2ff', icon:'🖥️', label:'Pantalla' },
      Micas: { bg:'#1b2540', fg:'#599fff', icon:'🛡️', label:'Mica' },
      Accesorios: { bg:'#19368f', fg:'#bcdaff', icon:'🔌', label:'Accesorio' },
      Baterias: { bg:'#1447e1', fg:'#eef6ff', icon:'🔋', label:'Batería' }
    };
    const c = map[p?.categoria] || { bg:'#1b2540', fg:'#8ec2ff', icon:'📦', label:'Producto' };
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

  // ---- Anuncios rotativos ----
  const promos = [
    { icon:'🎄', tag:'Navidad', title:'¡Felices fiestas de parte de LeonTech!', text:'Descubre las ofertas de covers y micas.', btn:'Ver ofertas' },
    { icon:'⚡', tag:'Express', title:'Reparación en el día', text:'Diagnóstico gratis y entrega rápida.', btn:'Saber más' },
    { icon:'🔋', tag:'Baterías', title:'Baterías originales con garantía', text:'Cambio en muy poco tiempo.', btn:'Ver baterías' },
    { icon:'🛡️', tag:'Micas', title:'Protección premium', text:'Micas de cristal y Anti Espias desde 2000$.', btn:'Ver micas' }
  ];
  let promoIdx = 0;
  let promoTimer = null;

  function renderPromo() {
    const p = promos[promoIdx];
    const iconEl = $('#promoIcon'), tagEl = $('#promoTag'), titleEl = $('#promoTitle'), textEl = $('#promoText'), btnEl = $('#promoBtn'), barEl = $('#promoBar');
    if (!iconEl) return;
    iconEl.textContent = p.icon;
    tagEl.textContent = p.tag;
    titleEl.textContent = p.title;
    textEl.textContent = p.text;
    btnEl.textContent = p.btn;
    btnEl.classList.remove('hidden');
    barEl.style.width = '0%';
    // animación barra
    requestAnimationFrame(() => {
      barEl.style.transition = 'width 5s linear';
      barEl.style.width = '100%';
    });
    setTimeout(() => { barEl.style.transition = 'none'; }, 5100);
  }

  function startPromos() {
    if (!$('#promoBanner')) return;
    renderPromo();
    promoTimer = setInterval(() => {
      promoIdx = (promoIdx + 1) % promos.length;
      renderPromo();
    }, 5000);
  }

  // ---- Carrusel de productos ----
  async function loadCarousel() {
    const wrap = $('#featuredCarousel');
    if (!wrap) return;
    try {
      const res = await fetch('/api/catalog');
      const products = res.ok ? await res.json() : [];
      if (!products.length) {
        wrap.innerHTML = '<p class="text-slate-500 text-sm">Aún no hay productos para mostrar.</p>';
        return;
      }
      // Mezclar y quedarnos con hasta 12
      const shuffled = [...products].sort(() => Math.random() - 0.5).slice(0, 12);
      wrap.innerHTML = shuffled.map(p => `
        <div class="snap-start shrink-0 w-56 md:w-64 card !p-3 hover:border-brand-500/40 transition-transform duration-300 hover:-translate-y-1">
          <div class="relative overflow-hidden rounded-lg mb-2">
            <img src="${productImage(p)}" alt="${p.nombre}" class="w-full h-32 object-cover transition-transform duration-500 hover:scale-110">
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
    } catch {
      wrap.innerHTML = '<p class="text-slate-500 text-sm">No se pudo cargar el catálogo.</p>';
    }
  }

  function setupCarouselButtons() {
    const wrap = $('#featuredCarousel');
    const prev = $('#carouselPrev'), next = $('#carouselNext');
    if (!wrap || !prev || !next) return;
    const scrollAmount = () => Math.min(wrap.clientWidth * 0.8, 600);
    prev.addEventListener('click', () => wrap.scrollBy({ left: -scrollAmount(), behavior: 'smooth' }));
    next.addEventListener('click', () => wrap.scrollBy({ left: scrollAmount(), behavior: 'smooth' }));
    // Auto-scroll suave
    let auto = setInterval(() => {
      if (wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 5) {
        wrap.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        wrap.scrollBy({ left: scrollAmount(), behavior: 'smooth' });
      }
    }, 6000);
    wrap.addEventListener('mouseenter', () => clearInterval(auto));
    wrap.addEventListener('mouseleave', () => {
      auto = setInterval(() => {
        if (wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 5) {
          wrap.scrollTo({ left: 0, behavior: 'smooth' });
        } else {
          wrap.scrollBy({ left: scrollAmount(), behavior: 'smooth' });
        }
      }, 6000);
    });
  }

  // ---- Grid destacado (como antes pero con animación) ----
  async function loadGrid() {
    const grid = $('#featuredGrid');
    if (!grid) return;
    try {
      const res = await fetch('/api/catalog');
      const products = res.ok ? await res.json() : [];
      const featured = products.slice(0, 6);
      grid.innerHTML = featured.length === 0
        ? '<p class="text-slate-500 text-sm col-span-full">Aún no hay productos disponibles.</p>'
        : featured.map((p, i) => `
          <div class="card !p-2 hover:border-brand-500/40 transition transform hover:-translate-y-1 hover:shadow-xl hover:shadow-brand-500/10 reveal" style="transition-delay:${i * 60}ms">
            <div class="relative overflow-hidden rounded-lg mb-2">
              <img src="${productImage(p)}" alt="${p.nombre}" class="w-full h-24 object-cover transition-transform duration-500 hover:scale-110">
            </div>
            <div class="text-xs font-semibold truncate">${p.nombre}</div>
            <div class="text-sm font-bold text-brand-300">${fmt(p.precio)}</div>
          </div>`).join('');
      // animación de aparición
      requestAnimationFrame(() => {
        grid.querySelectorAll('.reveal').forEach(el => el.classList.add('reveal-in'));
      });
    } catch {
      grid.innerHTML = '';
    }
  }

  // ---- Init ----
  function init() {
    startPromos();
    loadCarousel();
    setupCarouselButtons();
    loadGrid();
    // Si el usuario vuelve a la landing, refrescar
    document.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'exitPortalBtn') {
        setTimeout(() => { loadCarousel(); loadGrid(); startPromos(); }, 200);
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();