/* ===== DECORACIÓN NAVIDEÑA ===== */
(function () {
  // Evita duplicar si se carga dos veces
  if (window.__xmasLoaded) return;
  window.__xmasLoaded = true;

  // --- Luces de navidad ---
  const lights = document.createElement('div');
  lights.className = 'christmas-lights';
  document.body.appendChild(lights);

  // --- Nieve (canvas) ---
  const canvas = document.createElement('canvas');
  canvas.id = 'snowCanvas';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let W, H, flakes = [];

  function resize() {
    W = canvas.width = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  const NUM = window.innerWidth < 600 ? 40 : 90;
  for (let i = 0; i < NUM; i++) {
    flakes.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 2.2 + 0.6,
      vy: Math.random() * 0.7 + 0.3,
      vx: (Math.random() - 0.5) * 0.4,
      o: Math.random() * 0.6 + 0.3
    });
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (const f of flakes) {
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${f.o})`;
      ctx.fill();
      f.y += f.vy;
      f.x += f.vx + Math.sin(f.y / 40) * 0.2;
      if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W; }
      if (f.x > W + 5) f.x = -5;
      if (f.x < -5) f.x = W + 5;
    }
    requestAnimationFrame(draw);
  }
  draw();

  // --- Copos decorativos CSS en el fondo ---
  const glyphs = ['❄', '❅', '❆', '✻', '✼'];
  for (let i = 0; i < 8; i++) {
    const s = document.createElement('div');
    s.className = 'snowflake';
    s.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
    s.style.left = Math.random() * 100 + 'vw';
    s.style.fontSize = Math.random() * 16 + 10 + 'px';
    s.style.animationDuration = Math.random() * 8 + 8 + 's';
    s.style.animationDelay = -Math.random() * 10 + 's';
    document.body.appendChild(s);
  }

  // --- Santa flotante ---
  const santa = document.createElement('div');
  santa.id = 'santaFloat';
  santa.title = '¡Ho ho ho!';
  santa.textContent = '🎅';
  santa.addEventListener('click', () => {
    santa.textContent = '🎁';
    setTimeout(() => (santa.textContent = '🎅'), 1500);
  });
  document.body.appendChild(santa);

  // --- Gorritos en logos y avatares ---
  function addHats() {
    document.querySelectorAll(
      'header .w-10, #sidebar .w-11, #userInitial, #landingView nav .w-10'
    ).forEach(el => {
      if (!el.classList.contains('santa-hat') && el.offsetParent !== null) {
        el.classList.add('santa-hat');
      }
    });
  }
  addHats();
  const observer = new MutationObserver(() => addHats());
  observer.observe(document.body, { childList: true, subtree: true });

  // --- Banner navideño en la landing ---
  const landing = document.getElementById('landingView');
  if (landing) {
    const banner = document.createElement('div');
    banner.className = 'xmas-banner';
    banner.textContent = '🎄 ¡Feliz Navidad y próspero Año Nuevo! 🎁';
    const nav = landing.querySelector('nav');
    if (nav && nav.nextSibling) landing.insertBefore(banner, nav.nextSibling);
    else landing.prepend(banner);
  }

  // --- Modo navideño en body ---
  document.body.classList.add('xmas-on');
})();
  // Botón para apagar/encender decoración
  const toggle = document.createElement('button');
  toggle.textContent = '🎄';
  toggle.title = 'Activar/desactivar decoración navideña';
  toggle.style.cssText = 'position:fixed;bottom:70px;right:18px;z-index:46;' +
    'width:42px;height:42px;border-radius:50%;border:none;cursor:pointer;' +
    'background:rgba(255,255,255,.15);color:#fff;font-size:20px;backdrop-filter:blur(6px);';
  toggle.addEventListener('click', () => {
    const on = !document.body.classList.contains('xmas-on');
    document.body.classList.toggle('xmas-on', on);
    canvas.style.display = on ? '' : 'none';
    lights.style.display = on ? '' : 'none';
    document.querySelectorAll('.snowflake').forEach(s => s.style.display = on ? '' : 'none');
    document.querySelectorAll('.santa-hat').forEach(e => e.classList.toggle('santa-hat', on));
    santa.style.display = on ? '' : 'none';
  });
  document.body.appendChild(toggle);