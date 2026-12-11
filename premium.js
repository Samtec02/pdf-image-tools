/* =====================================================================
   Premium: entitlement (signed token), free limits, plan screen, checkout
   Loaded after app.js.
   ===================================================================== */
const CFG = window.PIT_CONFIG || {};
const FREE = Object.assign({ opsPerDay: 5, maxFileMB: 10, maxFiles: 5, maxPages: 20, premiumToolTrialsPerDay: 1 }, CFG.FREE || {});
const DEMO = !CFG.API_BASE;
const PAGE_TOOLS = ['compress-pdf', 'pdf-jpg', 'pdf-word', 'target-pdf', 'ocr-word'];
const ent = { premium: false, plan: '', exp: 0, key: '' };   // exp = license end (ms)
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------------------------------------------------------- device + token */
function deviceId() {
  let d = LS.get('pit_device', '');
  if (!d) {
    const a = new Uint8Array(16); crypto.getRandomValues(a);
    d = Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
    LS.set('pit_device', d);
  }
  return d;
}
function b64uDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u;
}
async function verifyToken(tok) {
  try {
    if (!CFG.PUBLIC_KEY_JWK || !tok) return null;
    const [p, s] = tok.split('.');
    const key = await crypto.subtle.importKey('jwk', CFG.PUBLIC_KEY_JWK, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64uDecode(s), new TextEncoder().encode(p));
    if (!ok) return null;
    const pl = JSON.parse(new TextDecoder().decode(b64uDecode(p)));
    if (pl.sub !== deviceId() || !(pl.exp * 1000 > Date.now())) return null;
    return pl;
  } catch (e) { return null; }
}
async function loadEntitlement() {
  ent.premium = false; ent.plan = ''; ent.exp = 0;
  const now = Date.now(), seen = +LS.get('pit_seen', '0');
  const skewed = seen && now < seen - 864e5;                 // clock moved back more than a day
  if (!skewed) LS.set('pit_seen', String(Math.max(seen, now)));
  if (DEMO) {
    const e = +LS.get('pit_demo_exp', '0');
    if (e > now) { ent.premium = true; ent.plan = 'Demo'; ent.exp = e; }
  } else if (!skewed) {
    const pl = await verifyToken(LS.get('pit_token', ''));
    if (pl) { ent.premium = true; ent.plan = pl.plan || 'Premium'; ent.exp = (pl.lic || pl.exp) * 1000; }
  }
  ent.key = LS.get('pit_lic', '');
  updatePill();
}
const isPremium = () => ent.premium;

/* ---------------------------------------------------------------- server calls */
async function api(path, body, method) {
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(CFG.API_BASE + path, { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body || {}), signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Request failed (' + r.status + ').');
    return j;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('The server took too long to respond. Try again.');
    if (e instanceof TypeError) throw new Error('No internet connection.');
    throw e;
  } finally { clearTimeout(to); }
}
async function applyServerStatus(r) {
  if (r.now) LS.set('pit_seen', String(r.now * 1000));
  if (r.premium && r.token) { LS.set('pit_token', r.token); if (r.license_key) LS.set('pit_lic', r.license_key); }
  else if (r.premium === false) LS.del('pit_token');
  await loadEntitlement();
}
async function refreshEntitlement() {
  if (DEMO) return false;
  try { await applyServerStatus(await api('/status', { device_id: deviceId() })); return true; } catch (e) { return false; }
}
function openExternal(url) { if (IS_APP) { try { NATIVE.openUrl(url); return; } catch (e) {} } window.open(url, '_blank'); }

/* ---------------------------------------------------------------- free-tier limits */
const dayKey = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
function usage() {
  try { const u = JSON.parse(LS.get('pit_usage', '{}')); if (u.day === dayKey()) return u; } catch (e) {}
  return { day: dayKey(), ops: 0, tools: {} };
}
function opsLeft() { return Math.max(0, FREE.opsPerDay - usage().ops); }
function recordOp(id) {
  const u = usage(); u.ops++; u.tools[id] = (u.tools[id] || 0) + 1;
  LS.set('pit_usage', JSON.stringify(u)); updatePill();
}
function checkLimits(t) {
  if (isPremium()) return null;
  const u = usage();
  if (u.ops >= FREE.opsPerDay) return `You have used your ${FREE.opsPerDay} free operations for today.`;
  if (t.premium && (u.tools[t.id] || 0) >= FREE.premiumToolTrialsPerDay) return `“${t.title}” is a Premium tool. Your free daily trial is used.`;
  if (state.files.some(f => f.file.size > FREE.maxFileMB * 1048576)) return `Files larger than ${FREE.maxFileMB} MB need Premium.`;
  if (t.multi && state.files.length > FREE.maxFiles) return `Free accounts can combine up to ${FREE.maxFiles} files at a time.`;
  if (PAGE_TOOLS.includes(t.id) && state.files.reduce((n, f) => n + (f.pages || 0), 0) > FREE.maxPages) return `Free accounts can process PDFs of up to ${FREE.maxPages} pages.`;
  return null;
}

/* ---------------------------------------------------------------- pill, sheet, plan screen */
function fmtDate(ms) { return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
function daysLeft() { return Math.ceil((ent.exp - Date.now()) / 864e5); }
function updatePill() {
  const p = $('proPill'); if (!p) return;
  p.className = 'pill ' + (ent.premium ? 'pro' : 'free');
  p.textContent = ent.premium ? 'PRO' : 'Upgrade';
  if ($('screen-tools') && state.tab === 'tools') renderHome();
}
function showPaywall(reason) {
  $('sheetMsg').textContent = reason;
  $('sheet').classList.remove('hidden');
}
function hideSheet() { $('sheet').classList.add('hidden'); }

let selPlan = null, plansCache = null, waiting = false;
async function getPlans() {
  if (plansCache) return plansCache;
  let list = CFG.PLANS || [];
  if (!DEMO) { try { const r = await api('/plans', null, 'GET'); if (r.plans && r.plans.length) list = r.plans; } catch (e) {} }
  return (plansCache = list);
}
async function openPlans() {
  $('planScreen').classList.add('open'); $('planScreen').setAttribute('aria-hidden', 'false');
  renderPlans();
  if (!DEMO) { await refreshEntitlement(); }
  plansCache = null; await getPlans(); renderPlans();
}
function closePlans() { $('planScreen').classList.remove('open'); $('planScreen').setAttribute('aria-hidden', 'true'); }
const money = n => (CFG.CURRENCY || 'GHS') + ' ' + n;

async function renderPlans() {
  const plans = await getPlans(), box = $('planBody');
  if (!selPlan || !plans.find(p => p.id === selPlan)) selPlan = (plans.find(p => p.best) || plans[0] || {}).id;
  const left = daysLeft();
  const status = ent.premium
    ? `<div class="statcard pro"><b>Premium is active</b>${escapeHtml(ent.plan)} · until ${fmtDate(ent.exp)}${left <= 3 ? `<br><span class="warnline">Ends in ${Math.max(0, left)} day${left === 1 ? '' : 's'}. Renew below.</span>` : ''}${ent.key ? `<div class="keyline">License key: <b>${escapeHtml(ent.key)}</b><br><small>Keep it to restore Premium on a new phone.</small></div>` : ''}</div>`
    : `<div class="statcard"><b>Free plan</b>${opsLeft()} of ${FREE.opsPerDay} free operations left today</div>`;
  const perks = ['Unlimited operations and file sizes', 'Merge and convert any number of files', 'PDFs of any length', 'PDF and image to exact size (under 100 KB, 200 KB…)', 'ID and passport photos with print sheets'];
  box.innerHTML = `${status}
  ${DEMO ? `<div class="demo">Demo mode: payments are not connected. <button class="linkbtn" id="demoBtn">Try Premium for 7 days (demo)</button></div>` : ''}
  <h3 class="ph">What you get with Premium</h3>
  <ul class="perks">${perks.map(p => `<li>${icon('check', 18)}<span>${p}</span></li>`).join('')}</ul>
  <h3 class="ph">Choose a plan</h3>
  <div class="plans">${plans.map(p => `<label class="plan ${p.id === selPlan ? 'on' : ''}"><input type="radio" name="plan" value="${p.id}" ${p.id === selPlan ? 'checked' : ''}><div class="pm"><b>${escapeHtml(p.title)}</b>${p.best ? '<span class="best">Best value</span>' : ''}<small>${escapeHtml(p.note || '')}</small></div><div class="pp">${money(p.price)}<small>${p.days >= 365 ? '/year' : p.days >= 28 ? '/month' : '/' + p.days + ' days'}</small></div></label>`).join('')}</div>
  <div class="field" style="margin-top:14px"><label for="payEmail">Email (for your receipt)</label><input id="payEmail" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" value="${escapeHtml(LS.get('pit_email', ''))}"></div>
  <p class="hint">Pay securely with a card or mobile money (MTN MoMo, Telecel Cash, AirtelTigo Money). Mobile money plans do not renew automatically; you can renew any time.</p>
  <div id="payMsg"></div>
  <details class="restore"><summary>Already paid? Restore Premium</summary><div class="field"><label for="rsEmail">Email used for payment</label><input id="rsEmail" type="email" inputmode="email" value="${escapeHtml(LS.get('pit_email', ''))}"></div><div class="field"><label for="rsKey">License key</label><input id="rsKey" type="text" placeholder="PIT-XXXX-XXXX-XXXX" autocapitalize="characters"></div><button class="btn soft block" id="restoreBtn">Restore</button></details>`;
  const sel = plans.find(p => p.id === selPlan);
  const btn = $('payBtn'); btn.disabled = DEMO || !sel; btn.textContent = sel ? `Pay ${money(sel.price)}` : 'Pay';
  if (waiting) setWaiting(true);
}
function setPayMsg(html, err) { const m = $('payMsg'); if (m) m.innerHTML = html ? `<div class="result ${err ? 'err' : 'ok'}" style="margin:12px 0">${icon(err ? 'alert' : 'check', 22)}<div class="rb">${html}</div></div>` : ''; }
function setWaiting(on) {
  waiting = on;
  if (on) setPayMsg(`<b>Waiting for your payment</b>Finish paying in the browser, then come back here. Premium turns on automatically.<div class="acts"><button class="btn" id="checkNow">I have paid – check now</button></div>`);
  else if ($('payMsg')) setPayMsg('');
}
async function startCheckout() {
  const email = ($('payEmail').value || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setPayMsg('<b>Enter a valid email address</b>We use it for your receipt and to help you restore Premium.', true); return; }
  LS.set('pit_email', email);
  const btn = $('payBtn'); btn.disabled = true; btn.textContent = 'Opening payment…';
  try {
    const payload = { device_id: deviceId(), plan_id: selPlan, email };
    if (!IS_APP) payload.return_url = location.origin + location.pathname;     // Paystack sends the customer back here
    const r = await api('/checkout', payload);
    if (!IS_APP) { location.href = r.authorization_url; return; }              // same-tab redirect: popups are blocked on iPhones
    pollActivation(); openExternal(r.authorization_url);
  } catch (e) { setPayMsg('<b>Could not start payment</b>' + escapeHtml(e.message), true); }
  finally { btn.disabled = false; renderPlansButton(); }
}
async function renderPlansButton() { const plans = await getPlans(), sel = plans.find(p => p.id === selPlan), b = $('payBtn'); if (b && sel) b.textContent = `Pay ${money(sel.price)}`; }
async function pollActivation() {
  if (waiting) return; setWaiting(true);
  const before = ent.exp, end = Date.now() + 15 * 60 * 1000;
  while (waiting && Date.now() < end) {
    await sleep(4000);
    if (document.hidden) continue;
    if (await refreshEntitlement() && ent.premium && ent.exp > before) { activated(); return; }
  }
  if (waiting) setWaiting(false);
}
function activated() {
  waiting = false; toast('Premium is active. Thank you!'); renderPlans(); renderHome();
}
async function restoreLicense() {
  const email = $('rsEmail').value.trim(), key = $('rsKey').value.trim();
  if (!email || !key) { setPayMsg('<b>Enter your email and license key</b>', true); return; }
  try { await applyServerStatus(await api('/restore', { email, license_key: key, device_id: deviceId() })); LS.set('pit_email', email); if (ent.premium) activated(); else setPayMsg('<b>No active Premium found</b>The license may have expired.', true); }
  catch (e) { setPayMsg('<b>Could not restore</b>' + escapeHtml(e.message), true); }
}

/* ---------------------------------------------------------------- wiring */
$('proPill').addEventListener('click', openPlans);
$('sheetGo').addEventListener('click', () => { hideSheet(); openPlans(); });
$('sheetNo').addEventListener('click', hideSheet);
$('planBack').innerHTML = icon('back', 24);
$('planBack').addEventListener('click', closePlans);
$('planBody').addEventListener('change', e => { if (e.target.name === 'plan') { selPlan = e.target.value; document.querySelectorAll('.plan').forEach(l => l.classList.toggle('on', l.querySelector('input').checked)); renderPlansButton(); } });
$('planBody').addEventListener('click', e => {
  if (e.target.closest('#demoBtn')) { LS.set('pit_demo_exp', String(Date.now() + 7 * 864e5)); loadEntitlement().then(() => { renderPlans(); renderHome(); toast('Demo Premium active for 7 days'); }); }
  if (e.target.closest('#checkNow')) refreshEntitlement().then(() => { if (ent.premium) activated(); else toast('Payment not confirmed yet. Please wait a moment.'); });
  if (e.target.closest('#restoreBtn')) restoreLicense();
});
$('payBtn').addEventListener('click', startCheckout);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !DEMO) refreshEntitlement(); });

const baseOnBack = window.__onBack;
window.__onBack = function () {
  if (!$('sheet').classList.contains('hidden')) { hideSheet(); return true; }
  if ($('planScreen').classList.contains('open')) { closePlans(); return true; }
  return baseOnBack();
};

(async function initPremium() {
  await loadEntitlement();
  const qp = new URLSearchParams(location.search);
  if (!IS_APP && (qp.get('reference') || qp.get('trxref'))) {      // returning from the Paystack payment page
    history.replaceState(null, '', location.pathname);
    openPlans(); pollActivation();
  }
  if (ent.premium && daysLeft() <= 3 && LS.get('pit_remind', '') !== dayKey()) { LS.set('pit_remind', dayKey()); setTimeout(() => toast(`Your Premium ends in ${Math.max(0, daysLeft())} day(s). Tap PRO to renew.`), 1200); }
  refreshEntitlement();
})();

(function legalLinks() {
  const parts = [];
  if (CFG.TERMS_URL) parts.push(`<a href="#" data-u="${escapeHtml(CFG.TERMS_URL)}">Terms of Service</a>`);
  if (CFG.PRIVACY_URL) parts.push(`<a href="#" data-u="${escapeHtml(CFG.PRIVACY_URL)}">Privacy Policy</a>`);
  let html = parts.length ? 'By paying you agree to the ' + parts.join(' and ') + '.' : '';
  const about = (CFG.SUPPORT_CONTACT ? `Support: ${escapeHtml(CFG.SUPPORT_CONTACT)}<br>` : '') + parts.join(' · ');
  $('legal').innerHTML = html; $('aboutLegal').innerHTML = about;
  document.addEventListener('click', e => { const a = e.target.closest('a[data-u]'); if (a) { e.preventDefault(); openExternal(a.dataset.u); } });
})();
