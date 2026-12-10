'use strict';
/* =====================================================================
   PDF & Image Tools – app logic (runs fully offline, on-device)
   ===================================================================== */
const $ = id => document.getElementById(id);
const NATIVE = window.AndroidBridge || null;      // injected by the Android shell
const IS_APP = !!NATIVE;
const APP_VERSION = IS_APP ? (function(){ try { return NATIVE.version(); } catch(e){ return '1.0.0'; } })() : '1.0.0';
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MAX_PIXELS = IS_IOS ? 16e6 : 40e6;   // safe canvas budget (iOS Safari allows far less)
const MAX_SIDE = 8192;
const WEBP_OK = (() => { try { return document.createElement('canvas').toDataURL('image/webp').indexOf('data:image/webp') === 0; } catch (e) { return false; } })();
const outMime = m => (m === 'image/webp' && !WEBP_OK) ? 'image/png' : m;   // Safari cannot create WebP

if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
const PDF_OPTS = { cMapUrl: 'lib/cmaps/', cMapPacked: true, standardFontDataUrl: 'lib/standard_fonts/', isEvalSupported: false };

/* ---------------------------------------------------------------- icons */
const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  compress: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  merge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  filetext: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  swap: '<path d="M17 3l4 4-4 4M21 7H9M7 21l-4-4 4-4M3 17h12"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2"/>',
  resize: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m8 12.5 2.8 2.8L16 9.5"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  open: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>'
};
const icon = (n, s = 24) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---------------------------------------------------------------- tools */
const IMG_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.gif,.bmp';
const PDF_ACCEPT = 'application/pdf,.pdf';

const TOOLS = [
  { id: 'compress-pdf', group: 'pdf', kind: 'pdf', icon: 'compress', tone: 'red', title: 'Compress PDF', short: 'Reduce PDF file size',
    desc: 'Shrink a PDF by re-rendering each page as a compressed image. Works best on scanned or image-heavy documents. Text becomes part of the image.',
    cta: 'Compress PDF', run: compressPdf, options: optCompressPdf },
  { id: 'merge-pdf', group: 'pdf', kind: 'pdf', multi: true, icon: 'merge', tone: 'orange', title: 'Merge PDF', short: 'Combine PDFs into one',
    desc: 'Combine two or more PDF files into a single document. Use the arrows to set the order.',
    cta: 'Merge PDFs', run: mergePdf },
  { id: 'split-pdf', group: 'pdf', kind: 'pdf', icon: 'scissors', tone: 'amber', title: 'Split PDF', short: 'Extract pages',
    desc: 'Extract selected pages into a new PDF, or save every page as its own PDF in a ZIP.',
    cta: 'Split PDF', run: splitPdf, options: optSplit, bind: bindSplit },
  { id: 'rotate-pdf', group: 'pdf', kind: 'pdf', icon: 'rotate', tone: 'green', title: 'Rotate PDF', short: 'Rotate pages',
    desc: 'Rotate all pages, or only the pages you choose.',
    cta: 'Rotate PDF', run: rotatePdf, options: optRotate },
  { id: 'jpg-pdf', group: 'pdf', kind: 'image', multi: true, icon: 'image', tone: 'teal', title: 'JPG to PDF', short: 'Photos into a PDF',
    desc: 'Turn JPG, PNG or WebP images into a PDF, one image per page. Use the arrows to set the order.',
    cta: 'Create PDF', run: imageToPdf, options: optImagePdf },
  { id: 'pdf-jpg', group: 'pdf', kind: 'pdf', icon: 'file', tone: 'blue', title: 'PDF to JPG', short: 'Pages as images',
    desc: 'Convert PDF pages to JPG images. Several pages are saved together in a ZIP.',
    cta: 'Convert to JPG', run: pdfToJpg, options: optPdfJpg },
  { id: 'pdf-word', group: 'pdf', kind: 'pdf', icon: 'filetext', tone: 'indigo', title: 'PDF to Word', short: 'Create a .docx file',
    desc: 'Create a Word document from your PDF. Choose editable text, page pictures that keep the exact layout, or both.',
    cta: 'Convert to Word', run: pdfToWord, options: optPdfWord, bind: bindPdfWord },

  { id: 'compress-image', group: 'image', kind: 'image', icon: 'zap', tone: 'purple', title: 'Compress Image', short: 'Make photos smaller',
    desc: 'Reduce the file size of a photo while keeping it looking good.',
    cta: 'Compress image', run: compressImage, options: optCompressImage },
  { id: 'resize-image', group: 'image', kind: 'image', icon: 'resize', tone: 'pink', title: 'Resize Image', short: 'Change dimensions',
    desc: 'Change the pixel dimensions of an image.',
    cta: 'Resize image', run: resizeImage, options: optResize, bind: bindResize },
  { id: 'crop-image', group: 'image', kind: 'image', icon: 'crop', tone: 'orange', title: 'Crop Image', short: 'Cut to the size you need',
    desc: 'Crop an image using a preset shape or exact pixel values. The preview shows the area that will be kept.',
    cta: 'Crop image', run: cropImage, options: optCrop, bind: bindCrop },
  { id: 'jpg-png', group: 'image', kind: 'image', icon: 'swap', tone: 'blue', title: 'JPG ↔ PNG', short: 'Convert image format',
    desc: 'Convert an image between JPG, PNG and WebP.',
    cta: 'Convert image', run: convertImage, options: optConvert },
  { id: 'webp', group: 'image', kind: 'image', icon: 'globe', tone: 'teal', title: 'WebP Converter', short: 'Smaller web images',
    desc: 'Convert an image to the modern WebP format for smaller files.',
    cta: 'Convert to WebP', run: convertWebp, options: optWebp },
  { id: 'image-pdf', group: 'image', kind: 'image', multi: true, icon: 'layers', tone: 'red', title: 'Image to PDF', short: 'Images into a PDF',
    desc: 'Create a PDF from one or more images, one image per page. Use the arrows to set the order.',
    cta: 'Create PDF', run: imageToPdf, options: optImagePdf }
].concat(typeof TOOLS_EXTRA !== 'undefined' ? TOOLS_EXTRA : []);

const state = { tool: null, files: [], busy: false, img: null, previewUrl: null, tab: 'tools', group: 'all', query: '', lastSaved: null };

/* ---------------------------------------------------------------- helpers */
const tick = () => new Promise(r => setTimeout(r, 16));
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const baseName = n => n.replace(/\.[^/.]+$/, '') || 'file';
const extOf = m => m === 'image/png' ? '.png' : m === 'image/webp' ? '.webp' : '.jpg';
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImage = f => /^image\/(jpeg|png|webp|gif|bmp)$/.test(f.type) || /\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name);
function formatBytes(n) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'], i = Math.min(3, Math.floor(Math.log(n) / Math.log(1024)));
  return (n / Math.pow(1024, i)).toFixed(i ? 1 : 0) + ' ' + u[i];
}
function timeAgo(ts) {
  const s = Math.max(1, (Date.now() - ts) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  if (s < 172800) return 'Yesterday';
  return new Date(ts).toLocaleDateString();
}
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2600);
}
function humanizeError(e) {
  const m = (e && e.message) || String(e || '');
  if (e && e.name === 'PasswordException' || /encrypted|password/i.test(m)) return 'This PDF is password-protected. Remove the password first, then try again.';
  if (/Invalid PDF|Failed to parse|No PDF header|InvalidPDF|bad XRef/i.test(m) || (e && e.name === 'InvalidPDFException')) return 'This file is not a valid PDF, or it is damaged.';
  if (/pdfjsLib is not defined|PDFLib is not defined/i.test(m)) return 'The PDF engine did not load, so the site files are incomplete. Open your-site-address/check.html to see which file is missing.';
  if (/CMap|bcmap/i.test(m)) return 'This PDF uses a special font encoding that the web version cannot read. The Android app handles more PDFs.';
  if (/out of memory|allocation|Array buffer/i.test(m)) return 'The file is too large to process on this device. Try a smaller file or lower resolution.';
  return m || 'Something went wrong. Please try again.';
}

/* ---------------------------------------------------------------- native bridge / saving */
function bytesToBase64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return btoa(s);
}
async function saveBlob(blob, name, mime) {
  if (IS_APP) {
    const id = NATIVE.begin(name, mime);
    if (!id) throw new Error('Could not create the file on your device. Check storage space and permissions.');
    try {
      const CH = 768 * 1024; // multiple of 3 so each base64 chunk decodes independently
      for (let o = 0; o < blob.size; o += CH) {
        const buf = new Uint8Array(await blob.slice(o, o + CH).arrayBuffer());
        if (NATIVE.chunk(id, bytesToBase64(buf)) === false) throw new Error('Could not write the file. Your device may be out of storage space.');
      }
    } catch (e) { try { NATIVE.abort(id); } catch (_) {} throw e; }
    const r = JSON.parse(NATIVE.end(id));
    if (!r.ok) throw new Error(r.error || 'Could not save the file.');
    return { name: r.name, uri: r.uri, location: r.location, mime, size: blob.size };
  }
  return { name, uri: null, blob, location: '', mime, size: blob.size };   // web: saved when the user taps Download / Share
}
async function save(blob, name, mime) {
  const s = await saveBlob(blob, name, mime);
  if (IS_APP) addRecent(s);
  state.lastSaved = s;
  return s;
}

/* recent files */
function loadRecent() { try { return JSON.parse(localStorage.getItem('pit_recent') || '[]'); } catch (e) { return []; } }
function storeRecent(l) { try { localStorage.setItem('pit_recent', JSON.stringify(l)); } catch (e) {} }
function addRecent(s) {
  const l = loadRecent();
  l.unshift({ name: s.name, uri: s.uri, mime: s.mime, size: s.size, ts: Date.now() });
  storeRecent(l.slice(0, 30));
}
function fileTone(name) {
  const e = (name.split('.').pop() || '').toLowerCase();
  if (e === 'pdf') return ['red', 'file'];
  if (e === 'docx') return ['indigo', 'filetext'];
  if (e === 'zip') return ['amber', 'archive'];
  return ['blue', 'image'];
}
function renderRecent() {
  const l = loadRecent(), box = $('recentList');
  $('clearRecent').classList.toggle('hidden', !l.length);
  if (!l.length) { box.innerHTML = `<div class="empty">${icon('clock', 40)}No files yet.<br>Files you create will appear here.</div>`; return; }
  box.innerHTML = l.map((r, i) => {
    const [tone, ic] = fileTone(r.name);
    const acts = IS_APP && r.uri ? `<button class="mini" data-a="open" data-i="${i}" aria-label="Open">${icon('open', 20)}</button><button class="mini" data-a="share" data-i="${i}" aria-label="Share">${icon('share', 20)}</button>` : '';
    return `<div class="rrow tone-${tone}"><div class="fi">${icon(ic, 22)}</div><div class="fm"><div class="fn">${escapeHtml(r.name)}</div><div class="fs">${formatBytes(r.size)} · ${timeAgo(r.ts)}</div></div>${acts}</div>`;
  }).join('');
}
function canShareFile(s) {
  try { return !!(s && s.blob && navigator.canShare && navigator.canShare({ files: [new File([s.blob], s.name, { type: s.mime })] })); } catch (e) { return false; }
}
function webAction(kind, s) {
  if (!s || !s.blob) { toast('This file is no longer available. Run the tool again.'); return; }
  if (kind === 'share') {
    navigator.share({ files: [new File([s.blob], s.name, { type: s.mime })], title: s.name }).catch(e => { if (e && e.name !== 'AbortError') toast('Sharing is not available. Use Download instead.'); });
    return;
  }
  const a = document.createElement('a'), url = URL.createObjectURL(s.blob);
  a.href = url; a.download = s.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function nativeAction(kind, s) {
  if (!IS_APP) { webAction(kind, s); return; }
  if (!s || !s.uri) return;
  let r = 'error';
  try { r = kind === 'open' ? NATIVE.open(s.uri, s.mime) : NATIVE.share(s.uri, s.mime); } catch (e) {}
  if (r === 'missing') toast('This file was moved or deleted.');
  else if (r === 'noapp') toast('No app found to open this file type.');
  else if (r !== 'ok') toast('Could not complete that action.');
}

/* ---------------------------------------------------------------- navigation */
function showTab(t) {
  state.tab = t;
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + t));
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  if (t === 'recent') renderRecent();
}
function renderHome() {
  const q = state.query.trim().toLowerCase();
  const match = t => (state.group === 'all' || t.group === state.group) &&
    (!q || (t.title + ' ' + t.short + ' ' + t.desc).toLowerCase().includes(q));
  const card = t => `<button class="tool tone-${t.tone}" data-id="${t.id}"><div class="tile">${icon(t.icon, 24)}</div>${t.premium ? '<i class="protag">PRO</i>' : ''}<b>${escapeHtml(t.title)}</b><span>${escapeHtml(t.short)}</span></button>`;
  let html = '';
  [['pdf', 'PDF tools'], ['image', 'Image tools']].forEach(([g, label]) => {
    const list = TOOLS.filter(t => t.group === g && match(t));
    if (list.length) html += `<div class="sec">${label}</div><div class="grid">${list.map(card).join('')}</div>`;
  });
  $('toolGrid').innerHTML = html || `<div class="empty">${icon('search', 40)}No tools match “${escapeHtml(state.query)}”.</div>`;
}

function openTool(id) {
  const t = TOOLS.find(x => x.id === id); if (!t) return;
  resetToolState();
  state.tool = t;
  $('toolTitle').textContent = t.title;
  $('toolDesc').textContent = t.desc;
  $('pickerWrap').innerHTML = `<input id="fileInput" type="file" hidden ${t.multi ? 'multiple' : ''} accept="${t.kind === 'pdf' ? PDF_ACCEPT : IMG_ACCEPT}"><div id="pickBtn"></div>`;
  $('fileInput').addEventListener('change', e => { const l = [...e.target.files]; e.target.value = ''; onPick(l); });
  $('options').innerHTML = t.options ? `<div class="card"><h4>Options</h4>${t.options()}</div>` : '';
  $('options').classList.add('hidden');
  if (!WEBP_OK) $('options').querySelectorAll('option[value="image/webp"]').forEach(o => o.remove());
  if (t.bind) t.bind();
  renderPicker(); renderFiles(); updateGo();
  if (t.id === 'webp' && !WEBP_OK) showResult(false, 'Not supported on this browser', 'This browser cannot create WebP images. Use Chrome on Android or a computer, or pick another tool such as JPG ↔ PNG.');
  $('toolScroll').scrollTop = 0;
  $('toolScreen').classList.add('open');
  $('toolScreen').setAttribute('aria-hidden', 'false');
}
function closeTool() {
  $('toolScreen').classList.remove('open');
  $('toolScreen').setAttribute('aria-hidden', 'true');
  resetToolState();
}
function resetToolState() {
  if (state.previewUrl) { URL.revokeObjectURL(state.previewUrl); state.previewUrl = null; }
  state.files = []; state.img = null; state.busy = false; state.tool = null;
  $('preview').innerHTML = ''; $('fileList').innerHTML = ''; $('result').innerHTML = '';
  setProgress(null);
}
window.__onBack = function () {
  if ($('toolScreen').classList.contains('open')) { if (!state.busy) closeTool(); return true; }
  if (state.tab !== 'tools') { showTab('tools'); return true; }
  return false;
};

/* ---------------------------------------------------------------- picker / file list */
function renderPicker() {
  const t = state.tool, has = state.files.length > 0;
  const word = t.kind === 'pdf' ? 'PDF' : 'image';
  $('pickBtn').innerHTML = has
    ? `<button class="btn soft block" data-a="pick">${icon(t.multi ? 'plus' : 'upload', 20)}${t.multi ? 'Add more files' : 'Choose a different file'}</button>`
    : `<button class="picker" data-a="pick">${icon('upload', 34)}<span>Choose ${t.multi ? 'files' : 'a ' + word}</span><small>${t.kind === 'pdf' ? 'PDF files' : 'JPG, PNG or WebP images'}${t.multi ? ' · select several' : ''}</small></button>`;
}
function renderFiles() {
  const t = state.tool; if (!t) return;
  const ic = t.kind === 'pdf' ? 'file' : 'image';
  $('fileList').innerHTML = state.files.map((e, i) => {
    const meta = e.error ? `<div class="fs bad">${escapeHtml(e.error)}</div>` : `<div class="fs">${formatBytes(e.file.size)}${e.pages ? ' · ' + e.pages + (e.pages === 1 ? ' page' : ' pages') : ''}${e.dims ? ' · ' + e.dims : ''}</div>`;
    const mv = t.multi ? `<button class="mini" data-a="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${icon('up', 20)}</button><button class="mini" data-a="down" data-i="${i}" ${i === state.files.length - 1 ? 'disabled' : ''} aria-label="Move down">${icon('down', 20)}</button>` : '';
    return `<div class="frow"><div class="fi">${icon(ic, 20)}</div><div class="fm"><div class="fn">${escapeHtml(e.file.name)}</div>${meta}</div>${mv}<button class="mini" data-a="del" data-i="${i}" aria-label="Remove">${icon('x', 20)}</button></div>`;
  }).join('');
  $('options').classList.toggle('hidden', !state.files.length || !t.options);
}
function updateGo() {
  const t = state.tool, b = $('goBtn'); if (!t) return;
  const n = state.files.length;
  if (state.busy) { b.disabled = true; b.textContent = 'Working…'; return; }
  if (!n || (t.id === 'webp' && !WEBP_OK)) { b.disabled = true; b.textContent = t.cta; return; }
  if (t.id === 'merge-pdf' && n < 2) { b.disabled = true; b.textContent = 'Add at least 2 PDFs'; return; }
  b.disabled = false; b.textContent = t.cta;
}
async function onPick(list) {
  const t = state.tool; if (!t || !list.length) return;
  clearResult();
  const ok = list.filter(t.kind === 'pdf' ? isPdf : isImage);
  if (!ok.length) { showResult(false, 'Unsupported file', t.kind === 'pdf' ? 'Please choose a PDF file.' : 'Please choose a JPG, PNG or WebP image.'); return; }
  if (ok.length !== list.length) toast(`${list.length - ok.length} unsupported file(s) skipped`);
  const entries = ok.map(f => ({ file: f }));
  state.files = t.multi ? state.files.concat(entries) : entries;
  renderPicker(); renderFiles(); updateGo();
  if (t.kind === 'pdf') {
    for (const e of entries) {
      try { const d = await openPdf(e.file); e.pages = d.numPages; d.destroy(); }
      catch (err) { e.error = humanizeError(err); }
      renderFiles();
    }
    if (t.onPdfInfo) t.onPdfInfo();
    if (t.id === 'split-pdf') bindSplit();
  } else if (!t.multi) {
    await showImagePreview(entries[0]);
  }
}
$('fileList').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const i = +b.dataset.i, a = b.dataset.a, f = state.files;
  if (state.busy) return;
  if (a === 'del') f.splice(i, 1);
  else if (a === 'up' && i > 0) [f[i - 1], f[i]] = [f[i], f[i - 1]];
  else if (a === 'down' && i < f.length - 1) [f[i + 1], f[i]] = [f[i], f[i + 1]];
  if (!f.length) { $('preview').innerHTML = ''; state.img = null; }
  clearResult(); renderFiles(); updateGo(); renderPicker();
});
$('pickerWrap').addEventListener('click', e => { if (e.target.closest('[data-a="pick"]') && !state.busy) $('fileInput').click(); });

async function showImagePreview(entry) {
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  const url = state.previewUrl = URL.createObjectURL(entry.file);
  $('preview').innerHTML = `<div class="preview"><div class="pv" id="pv"><img id="pvImg" alt="Preview" src="${url}"><div class="cropbox hidden" id="cropBox"></div></div></div>`;
  try {
    const img = await new Promise((res, rej) => { const im = $('pvImg'); if (im.complete && im.naturalWidth) res(im); else { im.onload = () => res(im); im.onerror = () => rej(new Error('Could not read this image.')); } });
    state.img = { w: img.naturalWidth, h: img.naturalHeight };
    entry.dims = `${state.img.w} × ${state.img.h} px`;
    renderFiles();
    const t = state.tool; if (t && t.onImage) t.onImage(state.img);
  } catch (err) {
    state.img = null; entry.error = humanizeError(err); $('preview').innerHTML = ''; renderFiles();
  }
}

/* ---------------------------------------------------------------- progress / results */
function setProgress(pct, label) {
  const p = $('prog');
  if (pct === null || pct === undefined) { p.classList.remove('on'); $('progBar').style.width = '0%'; return; }
  p.classList.add('on'); $('progBar').style.width = Math.max(0, Math.min(100, pct)) + '%'; $('progLbl').textContent = label || '';
}
function clearResult() { $('result').innerHTML = ''; }
function showResult(ok, title, msg, saved, note) {
  const box = $('result');
  let acts = '';
  if (ok && !IS_APP && saved && saved.blob) acts = `<div class="acts"><button class="btn" data-a="download">${icon('download', 18)}Download</button>${canShareFile(saved) ? `<button class="btn" data-a="share">${icon('share', 18)}Share / Save to Files</button>` : ''}</div>`;
  if (ok && IS_APP && saved && saved.uri) acts = `<div class="acts"><button class="btn" data-a="open">${icon('open', 18)}Open</button><button class="btn" data-a="share">${icon('share', 18)}Share</button></div>`;
  box.innerHTML = `<div class="result ${ok ? 'ok' : 'err'}">${icon(ok ? 'check' : 'alert', 24)}<div class="rb"><b>${escapeHtml(title)}</b>${escapeHtml(msg)}${note ? `<div class="note">${escapeHtml(note)}</div>` : ''}${acts}</div></div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
$('result').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (b) nativeAction(b.dataset.a, state.lastSaved);
});
function savedMsg(s) { return IS_APP ? `Saved as ${s.name} in ${s.location}.` : `${s.name} is ready. Tap Download to save it.`; }

async function runTool() {
  const t = state.tool; if (!t || state.busy) return;
  clearResult();
  const why = typeof checkLimits === 'function' ? checkLimits(t) : null;
  if (why) { showPaywall(why); return; }
  state.busy = true; updateGo(); setProgress(0, 'Starting…');
  const bad = state.files.find(f => f.error);
  try {
    if (bad && t.kind === 'pdf') throw new Error(bad.error);
    await tick();
    const out = await t.run();
    setProgress(100, 'Done');
    if (typeof recordOp === 'function') recordOp(t.id);
    showResult(true, out.title || 'Done', out.message, out.saved, out.note);
  } catch (e) {
    console.error(e);
    showResult(false, 'Could not complete', humanizeError(e));
  } finally {
    state.busy = false; updateGo(); setTimeout(() => { if (!state.busy) setProgress(null); }, 600);
  }
}

/* ---------------------------------------------------------------- shared image helpers */
function loadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not read this image. It may be damaged or in an unsupported format.')); };
    img.src = url;
  });
}
function scaleDown(w, h, maxSide) {
  if (maxSide && Math.max(w, h) > maxSide) { const k = maxSide / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
  if (w * h > MAX_PIXELS) { const k = Math.sqrt(MAX_PIXELS / (w * h)); w = Math.floor(w * k); h = Math.floor(h * k); }
  return { w: Math.max(1, w), h: Math.max(1, h) };
}
function makeCanvas(w, h, whiteBg) {
  if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) throw new Error('The image is too large for this device. Use a smaller size.');
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (whiteBg) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
  return { c, ctx };
}
function canvasToBlob(c, mime, q) {
  return new Promise((res, rej) => c.toBlob(b => {
    if (!b) return rej(new Error('Could not encode the image.'));
    if (b.type !== mime) return rej(new Error('This device cannot create ' + (mime === 'image/jpeg' ? 'JPG' : mime.replace('image/', '').toUpperCase()) + ' images.'));
    res(b);
  }, mime, q));
}
function freeCanvas(c) { c.width = c.height = 0; }
const srcMime = f => /png/i.test(f.type) || /\.png$/i.test(f.name) ? 'image/png' : /webp/i.test(f.type) || /\.webp$/i.test(f.name) ? 'image/webp' : 'image/jpeg';

/* ---------------------------------------------------------------- IMAGE TOOLS */
function optCompressImage() {
  return `<div class="field"><label for="o_q">Quality</label><select id="o_q"><option value="0.9">High</option><option value="0.75" selected>Good</option><option value="0.6">Balanced</option><option value="0.45">Small file</option></select></div>
  <div class="field"><label for="o_max">Maximum size</label><select id="o_max"><option value="0" selected>Keep original size</option><option value="2560">Large (2560 px)</option><option value="1920">Medium (1920 px)</option><option value="1280">Small (1280 px)</option></select><span class="hint">Reducing the size gives the biggest savings.</span></div>
  <div class="field"><label for="o_fmt">Output format</label><select id="o_fmt"><option value="image/jpeg" selected>JPG</option><option value="image/webp">WebP (smaller)</option></select></div>`;
}
async function compressImage() {
  const file = state.files[0].file;
  const q = parseFloat($('o_q').value), maxSide = parseInt($('o_max').value) || 0, mime = $('o_fmt').value;
  setProgress(30, 'Reading image…');
  const img = await loadImage(file);
  const { w, h } = scaleDown(img.naturalWidth, img.naturalHeight, maxSide);
  setProgress(60, 'Compressing…'); await tick();
  const { c, ctx } = makeCanvas(w, h, true);
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await canvasToBlob(c, mime, q); freeCanvas(c);
  const s = await save(blob, baseName(file.name) + '_compressed' + extOf(mime), mime);
  const saved = Math.round((1 - blob.size / file.size) * 100);
  const bigger = blob.size >= file.size;
  return { message: `${formatBytes(file.size)} → ${formatBytes(blob.size)}${bigger ? '' : ` (${saved}% smaller)`}. ${savedMsg(s)}`, saved: s,
    note: bigger ? 'The result is not smaller than the original. This image is already well compressed. Try a lower quality or a smaller maximum size.' : '' };
}

function optResize() {
  return `<div class="field"><label>Quick scale</label><div class="qchips" id="o_scale"><button class="chip" data-p="75">75%</button><button class="chip" data-p="50">50%</button><button class="chip" data-p="25">25%</button></div></div>
  <div class="row2"><div class="field"><label for="o_w">Width (px)</label><input id="o_w" type="number" inputmode="numeric" min="1" max="${MAX_SIDE}"></div>
  <div class="field"><label for="o_h">Height (px)</label><input id="o_h" type="number" inputmode="numeric" min="1" max="${MAX_SIDE}"></div></div>
  <label class="check"><input type="checkbox" id="o_lock" checked>Keep proportions</label>
  <div class="field" style="margin-top:10px"><label for="o_fmt">Format</label><select id="o_fmt"><option value="same" selected>Same as original</option><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div>`;
}
function bindResize() {
  const w = $('o_w'), h = $('o_h'), lock = $('o_lock');
  w.addEventListener('input', () => { if (lock.checked && state.img && +w.value > 0) h.value = Math.max(1, Math.round(+w.value * state.img.h / state.img.w)); });
  h.addEventListener('input', () => { if (lock.checked && state.img && +h.value > 0) w.value = Math.max(1, Math.round(+h.value * state.img.w / state.img.h)); });
  $('o_scale').addEventListener('click', e => {
    const b = e.target.closest('[data-p]'); if (!b || !state.img) return;
    w.value = Math.max(1, Math.round(state.img.w * b.dataset.p / 100)); h.value = Math.max(1, Math.round(state.img.h * b.dataset.p / 100));
  });
  state.tool.onImage = d => { w.value = d.w; h.value = d.h; };
}
async function resizeImage() {
  const file = state.files[0].file;
  const w = Math.round(+$('o_w').value), h = Math.round(+$('o_h').value);
  if (!(w > 0 && h > 0)) throw new Error('Enter a width and height greater than zero.');
  if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) throw new Error(`That size is too large for this device. Keep each side under ${MAX_SIDE} px.`);
  let mime = $('o_fmt').value; if (mime === 'same') mime = srcMime(file); mime = outMime(mime);
  setProgress(40, 'Resizing…');
  const img = await loadImage(file);
  const { c, ctx } = makeCanvas(w, h, mime === 'image/jpeg');
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, w, h);
  const blob = await canvasToBlob(c, mime, 0.92); freeCanvas(c);
  const s = await save(blob, `${baseName(file.name)}_${w}x${h}${extOf(mime)}`, mime);
  return { message: `Resized to ${w} × ${h} px (${formatBytes(blob.size)}). ${savedMsg(s)}`, saved: s };
}

function optCrop() {
  return `<div class="field"><label for="o_preset">Shape</label><select id="o_preset"><option value="free">Custom (pixel values)</option><option value="1:1">Square 1:1</option><option value="4:3">Landscape 4:3</option><option value="3:4">Portrait 3:4</option><option value="16:9">Wide 16:9</option><option value="9:16">Story 9:16</option></select></div>
  <div class="row2"><div class="field"><label for="o_x">Left (px)</label><input id="o_x" type="number" inputmode="numeric" min="0" value="0"></div><div class="field"><label for="o_y">Top (px)</label><input id="o_y" type="number" inputmode="numeric" min="0" value="0"></div>
  <div class="field"><label for="o_cw">Width (px)</label><input id="o_cw" type="number" inputmode="numeric" min="1"></div><div class="field"><label for="o_ch">Height (px)</label><input id="o_ch" type="number" inputmode="numeric" min="1"></div></div>`;
}
function bindCrop() {
  const ids = ['o_x', 'o_y', 'o_cw', 'o_ch'].map($);
  const draw = () => {
    const d = state.img, box = $('cropBox'); if (!d || !box) return;
    const [x, y, w, h] = ids.map(i => Math.round(+i.value) || 0);
    if (w <= 0 || h <= 0) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    box.style.left = (x / d.w * 100) + '%'; box.style.top = (y / d.h * 100) + '%';
    box.style.width = (w / d.w * 100) + '%'; box.style.height = (h / d.h * 100) + '%';
  };
  ids.forEach(i => i.addEventListener('input', () => { $('o_preset').value = 'free'; draw(); }));
  $('o_preset').addEventListener('change', e => {
    const d = state.img; if (!d || e.target.value === 'free') return;
    const [a, b] = e.target.value.split(':').map(Number);
    let w = d.w, h = Math.round(w * b / a);
    if (h > d.h) { h = d.h; w = Math.round(h * a / b); }
    $('o_cw').value = w; $('o_ch').value = h; $('o_x').value = Math.round((d.w - w) / 2); $('o_y').value = Math.round((d.h - h) / 2); draw();
  });
  state.tool.onImage = d => { $('o_x').value = 0; $('o_y').value = 0; $('o_cw').value = d.w; $('o_ch').value = d.h; $('o_preset').value = 'free'; draw(); };
}
async function cropImage() {
  const file = state.files[0].file;
  const x = Math.round(+$('o_x').value) || 0, y = Math.round(+$('o_y').value) || 0, w = Math.round(+$('o_cw').value), h = Math.round(+$('o_ch').value);
  const img = await loadImage(file);
  if (x < 0 || y < 0 || !(w > 0) || !(h > 0)) throw new Error('Enter valid crop values.');
  if (x + w > img.naturalWidth || y + h > img.naturalHeight) throw new Error(`The crop area goes outside the image (${img.naturalWidth} × ${img.naturalHeight} px).`);
  const mime = outMime(srcMime(file));
  setProgress(50, 'Cropping…');
  const { c, ctx } = makeCanvas(w, h, mime === 'image/jpeg');
  ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
  const blob = await canvasToBlob(c, mime, 0.92); freeCanvas(c);
  const s = await save(blob, `${baseName(file.name)}_cropped${extOf(mime)}`, mime);
  return { message: `Cropped to ${w} × ${h} px. ${savedMsg(s)}`, saved: s };
}

function optConvert() {
  return `<div class="field"><label for="o_to">Convert to</label><select id="o_to"><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div>
  <div class="field"><label for="o_q">Quality (JPG and WebP)</label><select id="o_q"><option value="0.92" selected>High</option><option value="0.8">Good</option><option value="0.6">Smaller</option></select><span class="hint">Transparent areas become white when converting to JPG.</span></div>`;
}
async function convertImage() {
  const file = state.files[0].file, mime = $('o_to').value, q = parseFloat($('o_q').value);
  setProgress(40, 'Converting…');
  const img = await loadImage(file);
  const { w, h } = scaleDown(img.naturalWidth, img.naturalHeight, 0);
  const { c, ctx } = makeCanvas(w, h, mime === 'image/jpeg');
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await canvasToBlob(c, mime, mime === 'image/png' ? undefined : q); freeCanvas(c);
  const s = await save(blob, baseName(file.name) + extOf(mime), mime);
  return { message: `Converted to ${mime === 'image/jpeg' ? 'JPG' : mime.replace('image/', '').toUpperCase()} (${formatBytes(blob.size)}). ${savedMsg(s)}`, saved: s };
}
function optWebp() {
  return `<div class="field"><label for="o_q">Quality</label><select id="o_q"><option value="0.9">High</option><option value="0.75" selected>Good</option><option value="0.6">Balanced</option></select></div>`;
}
async function convertWebp() {
  const file = state.files[0].file, q = parseFloat($('o_q').value);
  setProgress(40, 'Converting…');
  const img = await loadImage(file);
  const { w, h } = scaleDown(img.naturalWidth, img.naturalHeight, 0);
  const { c, ctx } = makeCanvas(w, h, false);
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await canvasToBlob(c, 'image/webp', q); freeCanvas(c);
  const s = await save(blob, baseName(file.name) + '.webp', 'image/webp');
  return { message: `${formatBytes(file.size)} → ${formatBytes(blob.size)}. ${savedMsg(s)}`, saved: s };
}

function optImagePdf() {
  return `<div class="field"><label for="o_ps">Page size</label><select id="o_ps"><option value="fit" selected>Fit to image</option><option value="a4">A4</option><option value="letter">Letter</option></select></div>
  <div class="field"><label for="o_or">Orientation</label><select id="o_or"><option value="auto" selected>Automatic</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select><span class="hint">Used with A4 and Letter.</span></div>
  <div class="field"><label for="o_mg">Margin</label><select id="o_mg"><option value="0">None</option><option value="20" selected>Small</option><option value="40">Medium</option></select></div>
  <div class="field"><label for="o_iq">Image quality</label><select id="o_iq"><option value="0.92">High</option><option value="0.8" selected>Good</option><option value="0.6">Smaller file</option></select></div>`;
}
async function imageToPdf() {
  const { PDFDocument } = PDFLib;
  const ps = $('o_ps').value, orient = $('o_or').value, m = parseInt($('o_mg').value) || 0, q = parseFloat($('o_iq').value);
  const A4 = [595.28, 841.89], LETTER = [612, 792];
  const pdf = await PDFDocument.create();
  const n = state.files.length;
  for (let i = 0; i < n; i++) {
    const file = state.files[i].file;
    setProgress(Math.round(i / n * 100), `Adding image ${i + 1} of ${n}`); await tick();
    const img = await loadImage(file);
    const { w, h } = scaleDown(img.naturalWidth, img.naturalHeight, 4096);
    const { c, ctx } = makeCanvas(w, h, true);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await canvasToBlob(c, 'image/jpeg', q); freeCanvas(c);
    const emb = await pdf.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    let pw, ph;
    if (ps === 'fit') {
      let f = 72 / 150; const long = Math.max(w, h) * f; if (long > 1500) f *= 1500 / long;
      pw = w * f + m * 2; ph = h * f + m * 2;
    } else {
      const d = ps === 'a4' ? A4 : LETTER;
      const land = orient === 'landscape' || (orient === 'auto' && w > h);
      pw = land ? d[1] : d[0]; ph = land ? d[0] : d[1];
    }
    const page = pdf.addPage([pw, ph]);
    const k = Math.min((pw - m * 2) / emb.width, (ph - m * 2) / emb.height);
    const dw = emb.width * k, dh = emb.height * k;
    page.drawImage(emb, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
  }
  setProgress(95, 'Saving PDF…');
  const bytes = await pdf.save();
  const name = (n === 1 ? baseName(state.files[0].file.name) : 'images') + '.pdf';
  const s = await save(new Blob([bytes], { type: 'application/pdf' }), name, 'application/pdf');
  return { message: `Created a PDF with ${n} page${n > 1 ? 's' : ''} (${formatBytes(bytes.length)}). ${savedMsg(s)}`, saved: s };
}

/* ---------------------------------------------------------------- PDF helpers */
async function openPdf(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  return pdfjsLib.getDocument(Object.assign({ data }, PDF_OPTS)).promise;
}
async function loadPdfLib(file) {
  return PDFLib.PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
}
function parsePageList(str, max) {
  const out = [], seen = new Set();
  String(str || '').split(',').forEach(part => {
    part = part.trim(); if (!part) return;
    const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
    const add = n => { if (n >= 1 && n <= max && !seen.has(n)) { seen.add(n); out.push(n); } };
    if (m) { let a = +m[1], b = +m[2]; if (a > b) [a, b] = [b, a]; for (let i = a; i <= b; i++) add(i); }
    else if (/^\d+$/.test(part)) add(+part);
  });
  return out;
}
function pagesFromInput(str, max) {
  if (!str || !str.trim()) return Array.from({ length: max }, (_, i) => i + 1);
  const p = parsePageList(str, max);
  if (!p.length) throw new Error(`No valid pages in “${str.trim()}”. This PDF has ${max} page${max > 1 ? 's' : ''}.`);
  return p;
}
async function renderPageJpeg(page, dpi, quality) {
  const base = page.getViewport({ scale: 1 });
  let s = dpi / 72; s = Math.min(s, 4096 / Math.max(base.width, base.height));
  const vp = page.getViewport({ scale: s });
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.floor(vp.width)); c.height = Math.max(1, Math.floor(vp.height));
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const blob = await canvasToBlob(c, 'image/jpeg', quality);
  const out = { bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height, ptW: base.width, ptH: base.height };
  freeCanvas(c); page.cleanup();
  return out;
}
const DPI_OPTIONS = (sel, list) => list.map(([v, l]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${l}</option>`).join('');

/* ---------------------------------------------------------------- PDF TOOLS */
function optCompressPdf() {
  return `<div class="field"><label for="o_q">Image quality</label><select id="o_q"><option value="0.85">High (larger file)</option><option value="0.7" selected>Good</option><option value="0.5">Balanced</option><option value="0.3">Small file</option></select><span class="hint">Lower quality gives a smaller file. Text becomes part of the page image.</span></div>
  <div class="field"><label for="o_dpi">Resolution</label><select id="o_dpi">${DPI_OPTIONS('150', [['96', 'Screen (96 DPI)'], ['150', 'Standard (150 DPI)'], ['200', 'High (200 DPI)']])}</select></div>`;
}
async function compressPdf() {
  const file = state.files[0].file, q = parseFloat($('o_q').value), dpi = parseInt($('o_dpi').value);
  const src = await openPdf(file), out = await PDFLib.PDFDocument.create();
  try {
    for (let p = 1; p <= src.numPages; p++) {
      setProgress((p - 1) / src.numPages * 100, `Compressing page ${p} of ${src.numPages}`); await tick();
      const page = await src.getPage(p);
      const r = await renderPageJpeg(page, dpi, q);
      const img = await out.embedJpg(r.bytes);
      const op = out.addPage([r.ptW, r.ptH]);
      op.drawImage(img, { x: 0, y: 0, width: r.ptW, height: r.ptH });
    }
  } finally { src.destroy(); }
  setProgress(96, 'Saving PDF…');
  const bytes = await out.save();
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const s = await save(blob, baseName(file.name) + '_compressed.pdf', 'application/pdf');
  const bigger = blob.size >= file.size;
  return { message: `${formatBytes(file.size)} → ${formatBytes(blob.size)}${bigger ? '' : ` (${Math.round((1 - blob.size / file.size) * 100)}% smaller)`}. ${savedMsg(s)}`, saved: s,
    note: bigger ? 'The new file is not smaller than the original, so this PDF is probably already optimized. Try “Small file” quality or a lower resolution.' : '' };
}

async function mergePdf() {
  const n = state.files.length;
  if (n < 2) throw new Error('Add at least two PDF files to merge.');
  const merged = await PDFLib.PDFDocument.create();
  let total = 0;
  for (let i = 0; i < n; i++) {
    setProgress(i / n * 100, `Adding ${state.files[i].file.name}`); await tick();
    const doc = await loadPdfLib(state.files[i].file);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach(p => merged.addPage(p)); total += pages.length;
  }
  setProgress(95, 'Saving PDF…');
  const bytes = await merged.save();
  const s = await save(new Blob([bytes], { type: 'application/pdf' }), 'merged.pdf', 'application/pdf');
  return { message: `Merged ${n} files into one PDF with ${total} pages (${formatBytes(bytes.length)}). ${savedMsg(s)}`, saved: s };
}

function optSplit() {
  return `<div class="field"><label for="o_mode">Mode</label><select id="o_mode"><option value="extract" selected>Extract selected pages</option><option value="each">Every page as a separate PDF (ZIP)</option></select></div>
  <div class="field" id="o_pgwrap"><label for="o_pages">Pages to extract</label><input id="o_pages" type="text" inputmode="text" placeholder="e.g. 1-3, 5, 7"><span class="hint" id="o_pghint">Use commas and ranges. Pages keep the order you type.</span></div>`;
}
function bindSplit() {
  const mode = $('o_mode'); if (!mode) return;
  const upd = () => { $('o_pgwrap').classList.toggle('hidden', mode.value === 'each'); };
  if (!mode._b) { mode._b = true; mode.addEventListener('change', upd); }
  const n = state.files[0] && state.files[0].pages;
  if ($('o_pghint')) $('o_pghint').textContent = (n ? `This PDF has ${n} page${n > 1 ? 's' : ''}. ` : '') + 'Use commas and ranges. Pages keep the order you type.';
  upd();
}
async function splitPdf() {
  const file = state.files[0].file, src = await loadPdfLib(file), total = src.getPageCount(), base = baseName(file.name);
  if ($('o_mode').value === 'each') {
    const items = [];
    for (let i = 0; i < total; i++) {
      setProgress(i / total * 100, `Splitting page ${i + 1} of ${total}`); await tick();
      const d = await PDFLib.PDFDocument.create(); const [pg] = await d.copyPages(src, [i]); d.addPage(pg);
      items.push({ name: `${base}_page${i + 1}.pdf`, data: await d.save() });
    }
    setProgress(95, 'Creating ZIP…');
    const s = await save(zipStore(items), base + '_pages.zip', 'application/zip');
    return { message: `Split into ${total} single-page PDFs in a ZIP file. ${savedMsg(s)}`, saved: s };
  }
  const pages = pagesFromInput($('o_pages').value, total);
  if (!$('o_pages').value.trim()) throw new Error('Enter the pages you want to extract, for example 1-3, 5.');
  setProgress(50, 'Extracting pages…'); await tick();
  const d = await PDFLib.PDFDocument.create();
  (await d.copyPages(src, pages.map(p => p - 1))).forEach(p => d.addPage(p));
  const bytes = await d.save();
  const s = await save(new Blob([bytes], { type: 'application/pdf' }), base + '_extracted.pdf', 'application/pdf');
  return { message: `Extracted ${pages.length} page${pages.length > 1 ? 's' : ''} (${formatBytes(bytes.length)}). ${savedMsg(s)}`, saved: s };
}

function optRotate() {
  return `<div class="field"><label for="o_ang">Rotation</label><select id="o_ang"><option value="90" selected>90° clockwise</option><option value="180">180°</option><option value="270">90° counter-clockwise</option></select></div>
  <div class="field"><label for="o_pages">Pages</label><input id="o_pages" type="text" placeholder="All pages"><span class="hint">Leave empty to rotate every page, or enter e.g. 2, 4-6.</span></div>`;
}
async function rotatePdf() {
  const file = state.files[0].file, ang = parseInt($('o_ang').value);
  const doc = await loadPdfLib(file), all = doc.getPages();
  const sel = pagesFromInput($('o_pages').value, all.length);
  setProgress(50, 'Rotating…'); await tick();
  sel.forEach(n => { const p = all[n - 1]; p.setRotation(PDFLib.degrees((((p.getRotation().angle || 0) + ang) % 360 + 360) % 360)); });
  const bytes = await doc.save();
  const s = await save(new Blob([bytes], { type: 'application/pdf' }), baseName(file.name) + '_rotated.pdf', 'application/pdf');
  return { message: `Rotated ${sel.length} page${sel.length > 1 ? 's' : ''} by ${ang}°. ${savedMsg(s)}`, saved: s };
}

function optPdfJpg() {
  return `<div class="field"><label for="o_q">Image quality</label><select id="o_q"><option value="0.92" selected>High</option><option value="0.8">Good</option><option value="0.6">Smaller</option></select></div>
  <div class="field"><label for="o_dpi">Resolution</label><select id="o_dpi">${DPI_OPTIONS('150', [['96', 'Screen (96 DPI)'], ['150', 'Standard (150 DPI)'], ['200', 'High (200 DPI)'], ['300', 'Print (300 DPI)']])}</select></div>
  <div class="field"><label for="o_pages">Pages</label><input id="o_pages" type="text" placeholder="All pages"><span class="hint">Leave empty for every page, or enter e.g. 1-3, 6.</span></div>`;
}
async function pdfToJpg() {
  const file = state.files[0].file, q = parseFloat($('o_q').value), dpi = parseInt($('o_dpi').value);
  const pdf = await openPdf(file), base = baseName(file.name), items = [];
  try {
    const pages = pagesFromInput($('o_pages').value, pdf.numPages);
    for (let i = 0; i < pages.length; i++) {
      setProgress(i / pages.length * 100, `Converting page ${pages[i]} (${i + 1} of ${pages.length})`); await tick();
      const r = await renderPageJpeg(await pdf.getPage(pages[i]), dpi, q);
      items.push({ name: `${base}_page${pages[i]}.jpg`, data: r.bytes });
    }
  } finally { pdf.destroy(); }
  let s;
  if (items.length === 1) s = await save(new Blob([items[0].data], { type: 'image/jpeg' }), items[0].name, 'image/jpeg');
  else { setProgress(96, 'Creating ZIP…'); s = await save(zipStore(items), base + '_images.zip', 'application/zip'); }
  return { message: `Converted ${items.length} page${items.length > 1 ? 's' : ''} to JPG${items.length > 1 ? ' (ZIP file)' : ''}. ${savedMsg(s)}`, saved: s };
}

/* ---- PDF to Word ---- */
function optPdfWord() {
  return `<div class="field"><label for="o_mode">Output</label><select id="o_mode"><option value="text" selected>Text only (editable)</option><option value="visual">Visual (page pictures, exact layout)</option><option value="hybrid">Hybrid (picture and text)</option></select><span class="hint" id="o_modehint"></span></div>
  <div class="field"><label for="o_dpi">Picture quality</label><select id="o_dpi">${DPI_OPTIONS('150', [['96', 'Standard (96 DPI)'], ['150', 'Good (150 DPI)'], ['200', 'High (200 DPI)']])}</select><span class="hint">Used for Visual and Hybrid.</span></div>
  <div class="field"><label for="o_pages">Pages</label><input id="o_pages" type="text" placeholder="All pages"><span class="hint">Leave empty for every page.</span></div>`;
}
function bindPdfWord() {
  const hints = { text: 'Editable text. Tables, columns and images are not rebuilt.', visual: 'Each page is inserted as a picture. Exact layout, but not editable.', hybrid: 'Each page picture followed by its extracted text.' };
  const sel = $('o_mode'), upd = () => { $('o_modehint').textContent = hints[sel.value]; };
  sel.addEventListener('change', upd); upd();
}
async function extractPageText(page) {
  const tc = await page.getTextContent();
  const items = tc.items.filter(it => it.str && it.str.length).map(it => ({
    s: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0, size: Math.abs(it.transform[3]) || it.height || 10 }));
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  items.forEach(it => {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= Math.max(2, it.size * 0.5)) last.items.push(it); else lines.push({ y: it.y, items: [it] });
  });
  const out = lines.map(l => {
    l.items.sort((a, b) => a.x - b.x);
    let t = '', prev = null;
    l.items.forEach(it => {
      if (prev) {
        const gap = it.x - (prev.x + prev.w);
        if (gap > it.size * 2.5) t += '\t';
        else if (gap > it.size * 0.15 && !/\s$/.test(t) && !/^\s/.test(it.s)) t += ' ';
      }
      t += it.s; prev = it;
    });
    return t.replace(/[ ]+$/g, '');
  }).filter(t => t.trim());
  // join wrapped lines into paragraphs
  const max = Math.max(0, ...out.map(t => t.length));
  const paras = []; let cur = '';
  out.forEach((t, i) => {
    cur = cur ? cur + ' ' + t.trim() : t;
    const longLine = t.length >= max * 0.8 && !/\t/.test(t), ends = /[.!?:;”"’)]$/.test(t.trim());
    if (!(longLine && !ends) || i === out.length - 1) { paras.push(cur); cur = ''; }
  });
  return paras;
}
async function pdfToWord() {
  const file = state.files[0].file, mode = $('o_mode').value, dpi = parseInt($('o_dpi').value);
  const pdf = await openPdf(file), collected = [];
  try {
    const pages = pagesFromInput($('o_pages').value, pdf.numPages);
    for (let i = 0; i < pages.length; i++) {
      setProgress(i / pages.length * 90, `Reading page ${pages[i]} (${i + 1} of ${pages.length})`); await tick();
      const page = await pdf.getPage(pages[i]), e = { page: pages[i] };
      if (mode !== 'text') e.image = await renderPageJpeg(page, dpi, 0.9);
      if (mode !== 'visual') e.text = await extractPageText(page);
      collected.push(e);
    }
  } finally { pdf.destroy(); }
  let note = '';
  if (mode !== 'visual') {
    const chars = collected.reduce((n, e) => n + (e.text || []).join('').length, 0);
    if (!chars) {
      if (mode === 'text') throw new Error('No text was found. This PDF looks scanned (it contains only pictures). Use the Visual output instead.');
      note = 'No text was found in this PDF (it looks scanned), so only page pictures were included.';
    }
  }
  setProgress(95, 'Building Word file…'); await tick();
  const blob = buildDocx(collected, mode);
  const s = await save(blob, baseName(file.name) + '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  return { message: `Converted ${collected.length} page${collected.length > 1 ? 's' : ''} (${formatBytes(blob.size)}). ${savedMsg(s)}`, saved: s, note: note || (mode === 'text' ? 'Tables, columns and images are not rebuilt in Text only mode.' : '') };
}

/* ---------------------------------------------------------------- DOCX builder */
function buildDocx(pages, mode) {
  const enc = new TextEncoder();
  const clean = s => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  const esc = s => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const media = [], body = [];
  let rid = 1, docPr = 1;
  const MAXW = 6120000, MAXH = 9000000;      // EMU: 17 cm x 25 cm content area
  const fit = (w, h) => { let W = MAXW, H = Math.round(h * MAXW / w); if (H > MAXH) { H = MAXH; W = Math.round(w * MAXH / h); } return [W, H]; };
  const runText = line => line.split('\t').map((seg, i) => (i ? '<w:r><w:tab/></w:r>' : '') + (seg ? `<w:r><w:t xml:space="preserve">${esc(seg)}</w:t></w:r>` : '')).join('');
  const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

  pages.forEach((e, idx) => {
    const last = idx === pages.length - 1;
    if (e.image) {
      const id = 'rIdImg' + (rid++), file = `page${e.page}.jpg`, pid = docPr++;
      media.push({ id, file, bytes: e.image.bytes });
      const [w, h] = fit(e.image.width, e.image.height);
      body.push(`<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w}" cy="${h}"/><wp:docPr id="${pid}" name="Page ${e.page}" descr="PDF page ${e.page}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${pid}" name="${file}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`);
    }
    if (e.text && e.text.length) {
      if (mode === 'hybrid') body.push(`<w:p><w:pPr><w:pStyle w:val="Heading3"/></w:pPr><w:r><w:t xml:space="preserve">Page ${e.page} – extracted text</w:t></w:r></w:p>`);
      e.text.forEach(line => body.push(`<w:p>${runText(line)}</w:p>`));
    } else if (mode === 'hybrid' && e.image) {
      body.push('<w:p/>');
    }
    if (!last && mode !== 'text') body.push(pageBreak);
    if (!last && mode === 'text') body.push('<w:p/>');
  });
  if (!body.length) body.push('<w:p/>');

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const documentXml = `${H}<w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const stylesXml = `${H}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style></w:styles>`;
  const types = `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
  const rels = `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const docRels = `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media.map(m => `<Relationship Id="${m.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.file}"/>`).join('')}</Relationships>`;
  const files = [
    { name: '[Content_Types].xml', data: enc.encode(types) }, { name: '_rels/.rels', data: enc.encode(rels) },
    { name: 'word/document.xml', data: enc.encode(documentXml) }, { name: 'word/_rels/document.xml.rels', data: enc.encode(docRels) },
    { name: 'word/styles.xml', data: enc.encode(stylesXml) }
  ];
  media.forEach(m => files.push({ name: 'word/media/' + m.file, data: m.bytes }));
  return zipStore(files, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}

/* ---------------------------------------------------------------- ZIP writer (store method) */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files, mime) {
  const enc = new TextEncoder(), parts = [], central = [];
  const d = new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let offset = 0;
  files.forEach(f => {
    const name = enc.encode(f.name), data = f.data, crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  });
  const cSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cSize, true); end.setUint32(16, offset, true);
  return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: mime || 'application/zip' });
}

/* ---------------------------------------------------------------- wire up UI */
$('goBtn').addEventListener('click', runTool);
$('backBtn').innerHTML = icon('back', 24);
$('backBtn').addEventListener('click', () => { if (!state.busy) closeTool(); });
document.querySelectorAll('[data-i]').forEach(el => { if (el.tagName === 'SPAN') el.innerHTML = icon(el.dataset.i, 24); });
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => showTab(b.dataset.t)));
$('toolGrid').addEventListener('click', e => { const b = e.target.closest('.tool'); if (b) openTool(b.dataset.id); });
$('chips').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  state.group = b.dataset.g; document.querySelectorAll('#chips .chip').forEach(c => c.classList.toggle('on', c === b)); renderHome();
});
$('search').addEventListener('input', e => { state.query = e.target.value; renderHome(); });
$('recentList').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  nativeAction(b.dataset.a, loadRecent()[+b.dataset.i]);
});
$('clearRecent').addEventListener('click', () => { storeRecent([]); renderRecent(); toast('History cleared (files stay on your device)'); });
if (IS_APP) document.addEventListener('contextmenu', e => { if (!/INPUT|TEXTAREA/.test(e.target.tagName)) e.preventDefault(); });
else {
  document.querySelector('.tab[data-t="recent"]').classList.add('hidden');   // the browser keeps downloads itself
  $('stepSave').innerHTML = 'Tap the action button, then tap <b>Download</b> (or <b>Share / Save to Files</b> on iPhone) to keep the result.';
  $('stepOpen').textContent = 'Find the file in your browser\'s downloads or in the Files app.';
}
$('ver').textContent = 'PDF & Image Tools · Version ' + APP_VERSION;
renderHome(); renderRecent();
if (!window.pdfjsLib || !window.PDFLib) toast('Some components failed to load. Please reinstall the app.');
