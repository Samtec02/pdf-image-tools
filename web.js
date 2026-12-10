/* =====================================================================
   Web-only behaviour (not shipped inside the Android app):
   service worker, install prompt / iPhone instructions, browser back button.
   ===================================================================== */
(function () {
  if (IS_APP) return;

  /* ---- offline + fast repeat visits ---- */
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

  /* ---- browser back button / iPhone swipe-back closes screens instead of leaving the site ---- */
  let pushed = 0, ignore = 0;
  const open = [['toolScreen', e => e.classList.contains('open')], ['planScreen', e => e.classList.contains('open')], ['sheet', e => !e.classList.contains('hidden')]];
  const openCount = () => open.filter(([id, f]) => f($(id))).length;
  const sync = () => {
    const n = openCount();
    while (pushed < n) { history.pushState({ ov: ++pushed }, ''); }
    while (pushed > n) { pushed--; ignore++; history.back(); }
  };
  const mo = new MutationObserver(sync);
  open.forEach(([id]) => mo.observe($(id), { attributes: true, attributeFilter: ['class'] }));
  window.addEventListener('popstate', () => {
    if (ignore > 0) { ignore--; return; }
    if (pushed > 0) {
      pushed--; window.__onBack();
      while (pushed < openCount()) history.pushState({ ov: ++pushed }, '');   // screen refused to close (busy)
    }
  });

  /* ---- "Add to Home Screen" ---- */
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone || LS.get('pit_install_dismiss', '')) return;
  let deferred = null;
  const bar = text => {
    if (document.getElementById('installBar')) return;
    const d = document.createElement('div'); d.className = 'install'; d.id = 'installBar';
    d.innerHTML = `<div style="flex:1">${text.html}</div>${text.button ? `<button class="btn" id="installGo">${text.button}</button>` : ''}<button class="mini" id="installX" aria-label="Dismiss">${icon('x', 20)}</button>`;
    $('screen-tools').insertBefore(d, $('screen-tools').firstChild);
    $('installX').onclick = () => { LS.set('pit_install_dismiss', '1'); d.remove(); };
    if ($('installGo')) $('installGo').onclick = async () => { if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; d.remove(); } };
  };
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; bar({ html: '<b>Install the app</b>Open it from your home screen, even offline.', button: 'Install' }); });
  if (IS_IOS && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent))
    bar({ html: '<b>Install on your iPhone</b>Tap the Share button, then <b>Add to Home Screen</b>.' });
})();
