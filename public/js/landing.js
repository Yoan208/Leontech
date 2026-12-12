// ===== ANUNCIOS ROTATIVOS (solo) =====
(function () {
  const $ = (s) => document.querySelector(s);
  const promos = [
    { icon:'🎄', tag:'Navidad', title:'¡Felices fiestas de parte de LeonTech!', text:'Descubre las ofertas en covers y micas.', btn:'Ver ofertas' },
    { icon:'⚡', tag:'Express', title:'Reparación en el día', text:'Diagnóstico gratis y entrega rápida.', btn:'Saber más' },
    { icon:'🔋', tag:'Baterías', title:'Baterías nuevas y con garantía', text:'Cambio en muy poco tiempo.', btn:'Ver baterías' },
    { icon:'🛡️', tag:'Micas', title:'Protección premium', text:'Micas de cristal y Anti Espias desde 2000$.', btn:'Ver micas' }
  ];
  let idx = 0;

  function render() {
    const banner = $('#promoBanner');
    if (!banner) return;
    const p = promos[idx];
    const icon = $('#promoIcon'), tag = $('#promoTag'), title = $('#promoTitle'), text = $('#promoText'), btn = $('#promoBtn'), bar = $('#promoBar');
    if (icon) icon.textContent = p.icon;
    if (tag) tag.textContent = p.tag;
    if (title) title.textContent = p.title;
    if (text) text.textContent = p.text;
    if (btn) { btn.textContent = p.btn; btn.classList.remove('hidden'); }
    if (bar) {
      bar.style.transition = 'none';
      bar.style.width = '0%';
      requestAnimationFrame(() => { bar.style.transition = 'width 5s linear'; bar.style.width = '100%'; });
    }
  }

  function start() {
    if (!$('#promoBanner')) return;
    render();
    setInterval(() => { idx = (idx + 1) % promos.length; render(); }, 5000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();