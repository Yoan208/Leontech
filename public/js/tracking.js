// ===== TRACKING DE VISITAS Y ACTIVIDAD =====
(function () {
  let vid = localStorage.getItem('visitorId');
  if (!vid) {
    vid = 'v-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
    localStorage.setItem('visitorId', vid);
  }
  window.LT_VISITOR_ID = vid;

  function post(path, body) {
    try {
      return fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).catch(() => {});
    } catch { return Promise.resolve(); }
  }

  // Visita al cargar
  post('/api/track/visit', {
    visitorId: vid,
    path: location.pathname + location.search,
    referrer: document.referrer || '',
    guestName: localStorage.getItem('guestName') || ''
  });

  window.LT_TRACK = {
    activity(action, detail = '') {
      post('/api/track/activity', {
        visitorId: vid,
        action,
        detail,
        guestName: localStorage.getItem('guestName') || ''
      });
    }
  };
})();