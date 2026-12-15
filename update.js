/* =====================================================================
   Update alerts for the installed Android app.
   The website publishes version.json. If it lists a higher versionCode than
   the installed app, the user sees an "Update available" message.
   ===================================================================== */
(function () {
  if (typeof IS_APP === 'undefined' || !IS_APP || !CFG.UPDATE_URL) return;
  let installed = 0, installedName = '';
  try { installed = +NATIVE.versionCode() || 0; installedName = NATIVE.version() || ''; } catch (e) {}
  if (!installed) return;                                   // very old shell without version info
  let latest = null, mustUpdate = false, checking = false;
  const sheet = $('updSheet');

  function renderAbout() {
    const has = !!latest;
    $('updCard').classList.toggle('hidden', !has);
    if (has) $('updCardTxt').textContent = `Version ${latest.versionName} is ready (you have ${installedName}).`;
    $('chkUpd').classList.remove('hidden');
  }
  function show(v, required) {
    latest = v; mustUpdate = required; renderAbout();
    $('updMsg').textContent = `Version ${v.versionName} is ready. You have version ${installedName}.`;
    $('updNotes').innerHTML = (v.notes || []).map(n => `<li>${escapeHtml(n)}</li>`).join('');
    $('updHint').textContent = 'Your browser will download the new file. Open it to install. Android may ask you to allow installs from your browser once. Your settings and Premium stay as they are.';
    $('updLater').classList.toggle('hidden', !!required);
    $('updTitle').textContent = required ? 'Please update' : 'Update available';
    sheet.classList.remove('hidden');
  }
  function download() {
    if (!latest || !latest.apkUrl) return;
    let ok = false; try { ok = NATIVE.openUrl(latest.apkUrl); } catch (e) {}
    if (!ok) toast('Could not open the download link.'); else toast('Download started. Open the file when it finishes.');
  }
  async function check(manual) {
    if (checking) return; checking = true;
    try {
      if (!manual && Date.now() - (+LS.get('pit_upd_checked', '0')) < 6 * 3600e3) { if (latest) renderAbout(); return; }
      const r = await fetch(CFG.UPDATE_URL + (CFG.UPDATE_URL.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const v = await r.json(); LS.set('pit_upd_checked', String(Date.now())); LS.set('pit_upd_info', JSON.stringify(v));
      if (!(+v.versionCode > installed)) { latest = null; renderAbout(); if (manual) toast('You have the latest version.'); return; }
      const required = !!(v.required || (v.minVersionCode && installed < +v.minVersionCode));
      const later = (() => { try { return JSON.parse(LS.get('pit_upd_later', '{}')); } catch (e) { return {}; } })();
      latest = v; mustUpdate = required; renderAbout();
      if (required || manual || later.code !== +v.versionCode || Date.now() > (later.until || 0)) show(v, required);
    } catch (e) { if (manual) toast('Could not check for updates. Check your internet connection.'); }
    finally { checking = false; }
  }
  $('updGo').addEventListener('click', download);
  $('updLater').addEventListener('click', () => { sheet.classList.add('hidden'); if (latest) LS.set('pit_upd_later', JSON.stringify({ code: +latest.versionCode, until: Date.now() + 24 * 3600e3 })); });
  $('updCardBtn').addEventListener('click', () => latest && show(latest, mustUpdate));
  $('chkUpd').addEventListener('click', () => check(true));
  const prevBack = window.__onBack;
  window.__onBack = function () { if (!sheet.classList.contains('hidden')) { if (!mustUpdate) sheet.classList.add('hidden'); return true; } return prevBack(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(false); });
  try { const c = JSON.parse(LS.get('pit_upd_info', 'null')); if (c && +c.versionCode > installed) { latest = c; mustUpdate = !!(c.required || (c.minVersionCode && installed < +c.minVersionCode)); } } catch (e) {}
  renderAbout();
  setTimeout(() => check(false), 2500);
})();
