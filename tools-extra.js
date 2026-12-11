/* =====================================================================
   Premium tools: exact-size compression (image + PDF) and ID / passport photos.
   Loaded before app.js; uses helpers from app.js at call time.
   ===================================================================== */
const SIZE_OPTIONS = [['50', '50 KB'], ['100', '100 KB'], ['200', '200 KB'], ['300', '300 KB'], ['500', '500 KB'], ['1024', '1 MB']];

function optTarget(defaultKb) {
  return `<div class="field"><label for="o_kb">Target size</label><select id="o_kb">${SIZE_OPTIONS.map(([v, l]) => `<option value="${v}" ${v === String(defaultKb) ? 'selected' : ''}>Under ${l}</option>`).join('')}<option value="custom">Custom…</option></select></div>
  <div class="field hidden" id="o_kbwrap"><label for="o_kbc">Custom size (KB)</label><input id="o_kbc" type="number" inputmode="numeric" min="10" value="150"></div>`;
}
function bindTarget() {
  $('o_kb').addEventListener('change', e => $('o_kbwrap').classList.toggle('hidden', e.target.value !== 'custom'));
}
function targetKb() {
  const v = $('o_kb').value, kb = v === 'custom' ? Math.round(+$('o_kbc').value) : +v;
  if (!(kb >= 10)) throw new Error('Enter a target size of at least 10 KB.');
  return kb;
}
const kbToBytes = kb => kb * 1000;   // 1 KB = 1000 bytes, so the file is under the limit whichever way a portal counts

/* Encode a drawable (image or canvas) as JPG under maxBytes by searching quality, then shrinking if needed. */
async function encodeUnder(src, w, h, maxBytes) {
  const { c, ctx } = makeCanvas(w, h, true);
  try {
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0, w, h);
    let b = await canvasToBlob(c, 'image/jpeg', 0.95);
    if (b.size <= maxBytes) return b;
    let lo = 0.05, hi = 0.95, best = await canvasToBlob(c, 'image/jpeg', lo);
    if (best.size > maxBytes) return null;
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2; b = await canvasToBlob(c, 'image/jpeg', mid);
      if (b.size <= maxBytes) { best = b; lo = mid; } else hi = mid;
    }
    return best;
  } finally { freeCanvas(c); }
}
async function fitToSize(src, sw, sh, maxBytes) {
  let w = sw, h = sh;
  for (let i = 0; i < 16; i++) {
    const b = await encodeUnder(src, w, h, maxBytes);
    if (b) return { blob: b, w, h };
    w = Math.round(w * 0.85); h = Math.round(h * 0.85);
    if (Math.min(w, h) < 100) break;
    await tick();
  }
  return null;
}

async function compressImageTarget() {
  const file = state.files[0].file, kb = targetKb();
  setProgress(25, 'Reading image…');
  const img = await loadImage(file);
  const { w, h } = scaleDown(img.naturalWidth, img.naturalHeight, 0);
  setProgress(55, 'Finding the best quality…'); await tick();
  const r = await fitToSize(img, w, h, kbToBytes(kb));
  if (!r) throw new Error(`This image cannot be made smaller than ${kb} KB without becoming too small to use. Choose a larger target.`);
  const s = await save(r.blob, `${baseName(file.name)}_${kb}KB.jpg`, 'image/jpeg');
  return { message: `${formatBytes(file.size)} → ${formatBytes(r.blob.size)} (limit ${kb} KB), ${r.w} × ${r.h} px. ${savedMsg(s)}`, saved: s };
}

const PDF_LADDER = [[150, 0.7], [130, 0.6], [110, 0.5], [96, 0.45], [84, 0.38], [72, 0.32], [60, 0.28], [50, 0.24]];
async function compressPdfTarget() {
  const file = state.files[0].file, kb = targetKb(), max = kbToBytes(kb);
  const src = await openPdf(file);
  let result = null, smallest = Infinity;
  try {
    for (let step = 0; step < PDF_LADDER.length && !result; step++) {
      const [dpi, q] = PDF_LADDER[step], out = await PDFLib.PDFDocument.create();
      for (let p = 1; p <= src.numPages; p++) {
        setProgress(((step + (p - 1) / src.numPages) / PDF_LADDER.length) * 100, `Attempt ${step + 1} of ${PDF_LADDER.length} · page ${p} of ${src.numPages}`); await tick();
        const r = await renderPageJpeg(await src.getPage(p), dpi, q);
        out.addPage([r.ptW, r.ptH]).drawImage(await out.embedJpg(r.bytes), { x: 0, y: 0, width: r.ptW, height: r.ptH });
      }
      const bytes = await out.save(); smallest = Math.min(smallest, bytes.length);
      if (bytes.length <= max) result = bytes;
    }
  } finally { src.destroy(); }
  if (!result) throw new Error(`The smallest this PDF can get is about ${formatBytes(smallest)}, which is above ${kb} KB. Choose a larger target, or split the PDF into fewer pages first.`);
  const s = await save(new Blob([result], { type: 'application/pdf' }), `${baseName(file.name)}_${kb}KB.pdf`, 'application/pdf');
  return { message: `${formatBytes(file.size)} → ${formatBytes(result.length)} (limit ${kb} KB). ${savedMsg(s)}`, saved: s,
    note: 'Pages are saved as images, so text can no longer be selected.' };
}

/* ---------------- ID / passport photo ---------------- */
const ID_PRESETS = { p3545: ['Passport 35 × 45 mm', 35, 45], p5151: ['Square 2 × 2 in (51 × 51 mm)', 51, 51], p3040: ['30 × 40 mm', 30, 40], p2535: ['25 × 35 mm', 25, 35], custom: ['Custom size (mm)', 0, 0] };
const ID_SHEETS = { single: ['Single photo', 0, 0], s46: ['Print sheet 4 × 6 in', 1200, 1800], sa4: ['Print sheet A4', 2480, 3508] };
const idState = { img: null };

function optIdPhoto() {
  return `<div class="field"><label for="o_id">Photo size</label><select id="o_id">${Object.entries(ID_PRESETS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select><span class="hint">Always check the exact size and rules your application asks for.</span></div>
  <div class="row2 hidden" id="o_idc"><div class="field"><label for="o_idw">Width (mm)</label><input id="o_idw" type="number" inputmode="decimal" min="10" max="150" value="35"></div><div class="field"><label for="o_idh">Height (mm)</label><input id="o_idh" type="number" inputmode="decimal" min="10" max="200" value="45"></div></div>
  <div class="field"><label for="o_zoom">Zoom</label><input id="o_zoom" type="range" min="100" max="300" value="100"></div>
  <div class="field"><label for="o_px">Move left / right</label><input id="o_px" type="range" min="-100" max="100" value="0"></div>
  <div class="field"><label for="o_py">Move up / down</label><input id="o_py" type="range" min="-100" max="100" value="0"></div>
  <div class="field"><label for="o_out">Output</label><select id="o_out">${Object.entries(ID_SHEETS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select><span class="hint">A print sheet repeats the photo so you can print and cut.</span></div>
  <div class="field" id="o_limwrap"><label for="o_lim">Maximum file size</label><select id="o_lim"><option value="0">No limit</option><option value="50">Under 50 KB</option><option value="100">Under 100 KB</option><option value="200">Under 200 KB</option></select></div>`;
}
function idDims() {
  const k = $('o_id').value;
  if (k !== 'custom') return { w: ID_PRESETS[k][1], h: ID_PRESETS[k][2] };
  const w = +$('o_idw').value, h = +$('o_idh').value;
  if (!(w >= 10 && h >= 10)) throw new Error('Enter a width and height of at least 10 mm.');
  return { w, h };
}
function idCrop(img, d) {
  const r = d.w / d.h, W = img.naturalWidth, H = img.naturalHeight, z = +$('o_zoom').value / 100;
  let cw, ch; if (W / H > r) { ch = H; cw = H * r; } else { cw = W; ch = W / r; }
  cw /= z; ch /= z;
  const x = (W - cw) / 2 + (+$('o_px').value / 100) * (W - cw) / 2, y = (H - ch) / 2 + (+$('o_py').value / 100) * (H - ch) / 2;
  return { x: Math.max(0, Math.min(W - cw, x)), y: Math.max(0, Math.min(H - ch, y)), cw, ch };
}
function idDrawPreview() {
  const cv = $('idCanvas'); if (!cv || !idState.img) return;
  let d; try { d = idDims(); } catch (e) { return; }
  const pw = 220, ph = Math.round(pw * d.h / d.w); cv.width = pw; cv.height = ph;
  const c = idCrop(idState.img, d), ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, pw, ph); ctx.drawImage(idState.img, c.x, c.y, c.cw, c.ch, 0, 0, pw, ph);
}
function bindIdPhoto() {
  const t = state.tool;
  const sync = () => { $('o_idc').classList.toggle('hidden', $('o_id').value !== 'custom'); $('o_limwrap').classList.toggle('hidden', $('o_out').value !== 'single'); idDrawPreview(); };
  ['o_id', 'o_idw', 'o_idh', 'o_zoom', 'o_px', 'o_py', 'o_out'].forEach(i => $(i).addEventListener('input', sync));
  t.onImage = async () => {
    idState.img = await loadImage(state.files[0].file);
    $('preview').innerHTML = '<div class="preview" style="padding:14px"><canvas id="idCanvas" style="border-radius:6px;box-shadow:0 1px 6px #0003"></canvas></div>';
    idDrawPreview();
  };
}
async function makeIdPhoto() {
  const file = state.files[0].file, d = idDims(), out = $('o_out').value, limKb = +$('o_lim').value;
  const img = idState.img || await loadImage(file);
  const dpi = 300; let pw = Math.round(d.w / 25.4 * dpi), ph = Math.round(d.h / 25.4 * dpi);
  const cap = Math.min(1, 2400 / Math.max(pw, ph)); pw = Math.round(pw * cap); ph = Math.round(ph * cap);
  const crop = idCrop(img, d);
  setProgress(40, 'Preparing photo…'); await tick();
  const photo = makeCanvas(pw, ph, true);
  photo.ctx.imageSmoothingQuality = 'high'; photo.ctx.drawImage(img, crop.x, crop.y, crop.cw, crop.ch, 0, 0, pw, ph);
  const tag = `${d.w}x${d.h}mm`, base = baseName(file.name);
  try {
    if (out === 'single') {
      let blob, note = '';
      if (limKb) {
        const r = await fitToSize(photo.c, pw, ph, kbToBytes(limKb));
        if (!r) throw new Error(`The photo cannot be made smaller than ${limKb} KB without becoming too small. Choose a larger limit.`);
        blob = r.blob; if (r.w !== pw) note = `To fit the size limit the photo was reduced to ${r.w} × ${r.h} px.`;
      } else blob = await canvasToBlob(photo.c, 'image/jpeg', 0.92);
      const s = await save(blob, `${base}_idphoto_${tag}.jpg`, 'image/jpeg');
      return { message: `Photo ${d.w} × ${d.h} mm (${formatBytes(blob.size)}). ${savedMsg(s)}`, saved: s, note };
    }
    const [label, SW0, SH0] = ID_SHEETS[out], m = 40, g = 20;
    const count = (SW, SH) => { const cols = Math.floor((SW - 2 * m + g) / (pw + g)), rows = Math.floor((SH - 2 * m + g) / (ph + g)); return { cols: Math.max(0, cols), rows: Math.max(0, rows) }; };
    let SW = SW0, SH = SH0, n = count(SW, SH);
    const alt = count(SH0, SW0); if (alt.cols * alt.rows > n.cols * n.rows) { SW = SH0; SH = SW0; n = alt; }
    if (!n.cols || !n.rows) throw new Error('This photo is too large to fit on that sheet. Choose a smaller size or a larger sheet.');
    const sheet = makeCanvas(SW, SH, true);
    const gw = n.cols * pw + (n.cols - 1) * g, gh = n.rows * ph + (n.rows - 1) * g, ox = Math.round((SW - gw) / 2), oy = Math.round((SH - gh) / 2);
    sheet.ctx.strokeStyle = '#c9ced8'; sheet.ctx.lineWidth = 2;
    for (let r = 0; r < n.rows; r++) for (let c = 0; c < n.cols; c++) {
      const x = ox + c * (pw + g), y = oy + r * (ph + g);
      sheet.ctx.drawImage(photo.c, x, y); sheet.ctx.strokeRect(x, y, pw, ph);
    }
    const blob = await canvasToBlob(sheet.c, 'image/jpeg', 0.92); freeCanvas(sheet.c);
    const s = await save(blob, `${base}_${out === 's46' ? '4x6' : 'A4'}_sheet_${tag}.jpg`, 'image/jpeg');
    return { message: `${n.cols * n.rows} photos (${d.w} × ${d.h} mm) on a ${label.replace('Print sheet ', '')} sheet. Print at 100% size / no scaling. ${savedMsg(s)}`, saved: s };
  } finally { freeCanvas(photo.c); }
}

const TOOLS_EXTRA = [
  { id: 'ocr-word', group: 'pdf', kind: 'pdf', premium: true, icon: 'scan', tone: 'indigo', title: 'Scanned PDF to Word', short: 'Reads scans into typed text',
    desc: 'For PDFs made from scans or photos. Reads the pages (OCR) and types the text into a Word file you can edit. English only. Takes longer than normal conversion.',
    cta: 'Read and convert', run: ocrToWord, options: optOcr },
  { id: 'target-pdf', group: 'pdf', kind: 'pdf', premium: true, icon: 'target', tone: 'red', title: 'PDF to exact size', short: 'Under 100 KB, 200 KB…',
    desc: 'Shrinks a PDF until it is under the size you choose. Made for job, school and exam portals with upload limits.',
    cta: 'Compress to size', run: compressPdfTarget, options: () => optTarget(200), bind: bindTarget },
  { id: 'target-image', group: 'image', kind: 'image', premium: true, icon: 'target', tone: 'purple', title: 'Image to exact size', short: 'Under 50 KB, 100 KB…',
    desc: 'Compresses a photo to just under the size you choose, keeping the best quality possible.',
    cta: 'Compress to size', run: compressImageTarget, options: () => optTarget(100), bind: bindTarget },
  { id: 'id-photo', group: 'image', kind: 'image', premium: true, icon: 'user', tone: 'teal', title: 'ID & passport photo', short: 'Crop, size, print sheet',
    desc: 'Crop a portrait to a standard photo size, then save it alone or as a ready-to-print sheet.',
    cta: 'Create photo', run: makeIdPhoto, options: optIdPhoto, bind: bindIdPhoto }
];
