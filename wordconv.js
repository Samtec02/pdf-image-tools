/* =====================================================================
   PDF -> Word
   1. "Editable" mode: real text with headings, bold/italic, lists, alignment,
      real Word tables and real (movable, resizable) pictures.
   2. "Scanned PDF" (OCR): reads page pictures and types the text.
   Loaded before tools-extra.js and app.js; uses their helpers at call time.
   ===================================================================== */

const WC_LIB = '';   // folder of the OCR engine files ('' in the flat web build)
const WC_BULLET = /^\s*([•●▪◦■□▫‣∙·\-–—*]|\d{1,3}[.)]|[A-Za-z][.)]|\([A-Za-z0-9]{1,3}\))\s+/;

/* ---------------------------------------------------------------- options */
function optPdfWord() {
  return `<div class="field"><label for="o_mode">Output</label><select id="o_mode"><option value="edit" selected>Editable document (recommended)</option><option value="text">Text only (no pictures)</option><option value="pictures">Exact look (page pictures, not editable)</option></select><span class="hint" id="o_modehint"></span></div>
  <div class="field"><label for="o_pages">Pages</label><input id="o_pages" type="text" placeholder="All pages"><span class="hint">Leave empty for every page, or enter e.g. 1-3, 6.</span></div>`;
}
function bindPdfWord() {
  const hints = {
    edit: 'Real text with headings, bold, lists and tables, plus the PDF\'s pictures as real pictures you can move and resize.',
    text: 'Only the text, as editable paragraphs.',
    pictures: 'Every page becomes one picture. It looks identical to the PDF but cannot be edited.'
  };
  const sel = $('o_mode'), upd = () => { $('o_modehint').textContent = hints[sel.value]; };
  sel.addEventListener('change', upd); upd();
}

/* ---------------------------------------------------------------- font helpers */
function wcFontInfo(page, id, style) {
  let name = '', bold = false, italic = false;
  try {
    if (page.commonObjs.has(id)) { const f = page.commonObjs.get(id); name = f.name || f.fallbackName || ''; bold = !!(f.bold || f.black); italic = !!f.italic; }
  } catch (e) { /* font object not available */ }
  if (/bold|black|heavy|semibold|demi/i.test(name)) bold = true;
  if (/italic|oblique/i.test(name)) italic = true;
  const nm = name + ' ' + ((style && style.fontFamily) || '');
  let family = 'Calibri';
  if (/courier|mono|consolas|typewriter/i.test(nm)) family = 'Courier New';
  else if (/sans|arial|helvet|verdana|tahoma|liberation|calibri|segoe|roboto/i.test(nm)) family = 'Arial';
  else if (/serif|times|georgia|garamond|palatino|cambria|minion|bookman|roman/i.test(nm)) family = 'Times New Roman';
  return { bold, italic, family };
}
function wcPush(seg, text, f) {
  if (!text) return;
  const last = seg.runs[seg.runs.length - 1], sz = Math.round(f.size * 2) / 2;
  if (last && last.b === f.b && last.i === f.i && last.size === sz && last.f === f.f) last.t += text;
  else seg.runs.push({ t: text, b: !!f.b, i: !!f.i, size: sz, f: f.f });
}
const wcText = o => o.runs.map(r => r.t).join('');

/* ---------------------------------------------------------------- page analysis */
async function wcImageBytes(obj) {
  const w = obj.width, h = obj.height;
  if (!(w > 0 && h > 0) || w * h > 36e6) return null;
  const k = Math.min(1, 1800 / Math.max(w, h)), tw = Math.max(1, Math.round(w * k)), th = Math.max(1, Math.round(h * k));
  const src = document.createElement('canvas'); src.width = w; src.height = h;
  const sctx = src.getContext('2d'); let alpha = false;
  if (obj.bitmap) sctx.drawImage(obj.bitmap, 0, 0);
  else {
    const d = obj.data, id = sctx.createImageData(w, h), o = id.data, kind = obj.kind;
    if (kind === 3) { o.set(d.subarray(0, o.length)); alpha = true; }
    else if (kind === 2) { for (let i = 0, j = 0; j < o.length; i += 3, j += 4) { o[j] = d[i]; o[j + 1] = d[i + 1]; o[j + 2] = d[i + 2]; o[j + 3] = 255; } }
    else if (kind === 1) {
      const rb = (w + 7) >> 3;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (d[y * rb + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0, j = (y * w + x) * 4; o[j] = o[j + 1] = o[j + 2] = v; o[j + 3] = 255; }
    } else return null;
    sctx.putImageData(id, 0, 0);
  }
  const c = document.createElement('canvas'); c.width = tw; c.height = th;
  const ctx = c.getContext('2d');
  if (!alpha) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, tw, th); }
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0, tw, th);
  src.width = src.height = 0;
  const png = alpha || tw * th < 90000;
  const blob = await canvasToBlob(c, png ? 'image/png' : 'image/jpeg', 0.88); c.width = c.height = 0;
  return { bytes: new Uint8Array(await blob.arrayBuffer()), ext: png ? 'png' : 'jpg', w: tw, h: th };
}

/** Finds the pictures painted on a page and where they are (viewport coordinates, y grows downwards). */
async function wcFindImages(page, ops, vp, decode) {
  const OPS = pdfjsLib.OPS, found = [], stack = [];
  let m = [1, 0, 0, 1, 0, 0], count = 0;
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], a = ops.argsArray[i];
    if (fn === OPS.save) stack.push(m.slice());
    else if (fn === OPS.restore) { if (stack.length) m = stack.pop(); }
    else if (fn === OPS.transform) m = mul(m, a);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(m.slice()); if (a && a[0]) m = mul(m, a[0]); }
    else if (fn === OPS.paintFormXObjectEnd) { if (stack.length) m = stack.pop(); }
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      count++;
      if (!decode || found.length >= 40) continue;
      const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => vp.convertToViewportPoint(m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]));
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      if (box.x1 - box.x0 < 12 || box.y1 - box.y0 < 12) continue;                       // specks and rules
      let obj = a[0];
      if (fn === OPS.paintImageXObject) {
        obj = await new Promise(res => { try { if (page.objs.has(a[0])) res(page.objs.get(a[0])); else page.objs.get(a[0], res); } catch (e) { res(null); } });
      }
      if (obj) found.push({ box, obj, id: fn === OPS.paintImageXObject ? a[0] : null });
    }
  }
  return { found, count };
}

async function wcAnalysePage(page, withImages) {
  const vp = page.getViewport({ scale: 1 }), W = vp.width, H = vp.height;
  const ops = await page.getOperatorList();            // also loads the fonts
  const tc = await page.getTextContent({ disableCombineTextItems: true });   // keep cells of a row separate
  const fcache = {}, items = [];
  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) continue;          // pdf.js adds blank items that bridge gaps; positions are used instead
    const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
    const fi = fcache[it.fontName] || (fcache[it.fontName] = wcFontInfo(page, it.fontName, tc.styles[it.fontName]));
    items.push({ s: it.str, x, y, w: it.width || 0, size: Math.hypot(it.transform[2], it.transform[3]) || it.height || 10, b: fi.bold, i: fi.italic, f: fi.family });
  }

  /* ---- lines, split into segments where there is a wide gap (columns / table cells) ---- */
  items.sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const it of items) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.y - it.y) <= Math.max(2, it.size * 0.45)) last.items.push(it); else rows.push({ y: it.y, items: [it] });
  }
  const lines = []; let chars = 0; const sizeCount = {};
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    const segs = []; let seg = null, prev = null;
    for (const it of r.items) {
      const gap = prev ? it.x - (prev.x + prev.w) : 0;
      if (!seg || gap > Math.max(it.size * 2.2, 14)) { seg = { x: it.x, right: it.x + it.w, runs: [] }; segs.push(seg); }
      else if (gap > it.size * 0.12 && !/\s$/.test(prev.s) && !/^\s/.test(it.s)) wcPush(seg, ' ', prev);
      wcPush(seg, it.s, it); seg.right = it.x + it.w; prev = it;
    }
    const good = [];
    for (const s of segs) {
      while (s.runs.length && !s.runs[0].t.trim()) s.runs.shift();
      while (s.runs.length && !s.runs[s.runs.length - 1].t.trim()) s.runs.pop();
      if (!s.runs.length) continue;
      s.runs[0].t = s.runs[0].t.replace(/^\s+/, ''); const l = s.runs[s.runs.length - 1]; l.t = l.t.replace(/\s+$/, '');
      s.text = wcText(s); good.push(s);
    }
    if (!good.length) continue;
    let big = 0, size = 10;
    for (const s of good) for (const run of s.runs) { sizeCount[run.size] = (sizeCount[run.size] || 0) + run.t.length; if (run.t.length >= big) { big = run.t.length; size = run.size; } }
    const text = good.map(s => s.text).join(' ');
    chars += text.replace(/\s/g, '').length;
    lines.push({ y: r.y, segs: good, left: good[0].x, right: good[good.length - 1].right, size, text });
  }
  let bodySize = 10, bc = -1; for (const k in sizeCount) if (sizeCount[k] > bc) { bc = sizeCount[k]; bodySize = +k; }
  const wide = lines.filter(l => l.text.length >= 15), ref = wide.length ? wide : lines;
  const frame = ref.length ? { left: Math.min(...ref.map(l => l.left)), right: Math.max(...ref.map(l => l.right)) } : { left: 54, right: W - 54 };
  frame.width = Math.max(60, frame.right - frame.left);

  /* ---- tables: consecutive lines whose cells line up ---- */
  const seq = []; // { kind:'line'|'table', ... }
  for (let i = 0; i < lines.length;) {
    const l = lines[i], n = l.segs.length;
    if (n >= 2) {
      const grp = [l];
      for (let j = i + 1; j < lines.length; j++) {
        const q = lines[j];
        if (q.segs.length !== n || q.y - lines[j - 1].y > Math.max(q.size, l.size) * 3.2) break;
        if (!q.segs.every((s, k) => Math.abs(s.x - l.segs[k].x) <= 9)) break;
        grp.push(q);
      }
      if (grp.length >= 2) { seq.push({ kind: 'table', rows: grp }); i += grp.length; continue; }
    }
    seq.push({ kind: 'line', line: l }); i++;
  }

  /* ---- paragraphs ---- */
  const allBold = l => l.segs.every(s => s.runs.every(r => r.b));
  const joinable = (cur, line) => {
    const last = cur.lines[cur.lines.length - 1], gap = line.y - last.y, lh = Math.max(last.size, line.size);
    if (gap <= 0 || gap > lh * 1.7) return false;
    if (Math.abs(line.size - last.size) > lh * 0.12) return false;
    if (Math.abs(line.left - cur.left) > lh * 3) return false;
    if (allBold(line) !== allBold(last)) return false;
    const full = last.right >= frame.right - frame.width * 0.12, ends = /[.!?:;”"')\]]\s*$/.test(last.text);
    return full || !ends;
  };
  const blocks = []; let cur = null;
  const flush = () => { if (cur) { blocks.push({ kind: 'p', lines: cur.lines, y: cur.lines[0].y, yEnd: cur.lines[cur.lines.length - 1].y, left: cur.left, right: cur.right }); cur = null; } };
  for (const e of seq) {
    if (e.kind === 'table') { flush(); blocks.push({ kind: 'table', rows: e.rows, y: e.rows[0].y, yEnd: e.rows[e.rows.length - 1].y }); continue; }
    const line = e.line, bullet = WC_BULLET.test(line.text);
    if (line.segs.length > 1) { /* stray multi-cell line: keep its tabs */ }
    if (cur && !bullet && joinable(cur, line)) { cur.lines.push(line); cur.left = Math.min(cur.left, line.left); cur.right = Math.max(cur.right, line.right); }
    else { flush(); cur = { lines: [line], left: line.left, right: line.right }; }
  }
  flush();

  /* ---- pictures ---- */
  const imgInfo = await wcFindImages(page, ops, vp, withImages);
  const hasText = chars > 0;
  if (withImages) {
    const done = new Set();
    for (const f of imgInfo.found) {
      const area = (f.box.x1 - f.box.x0) * (f.box.y1 - f.box.y0);
      if (hasText && area > W * H * 0.85) continue;                         // a scan sitting behind its own text layer
      const key = [f.id, Math.round(f.box.x0), Math.round(f.box.y0)].join('|');
      if (done.has(key)) continue; done.add(key);
      let enc = null; try { enc = await wcImageBytes(f.obj); } catch (e) { enc = null; }
      if (enc) blocks.push({ kind: 'img', enc, y: f.box.y0, yEnd: f.box.y1, box: f.box });
    }
  }
  blocks.sort((a, b) => a.y - b.y);
  return { W, H, frame, bodySize, blocks, chars, imageOps: imgInfo.count };
}

/* ---------------------------------------------------------------- DOCX builder */
function wcBuildDocx(pages, mode, ocrMode) {
  const enc = new TextEncoder();
  const clean = s => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  const esc = s => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const first = pages[0];
  const pgW = Math.round((first.W || 595) * 20), pgH = Math.round((first.H || 842) * 20);
  const marL = first.frame ? clamp(Math.round(first.frame.left * 20), 720, 2160) : 1080;
  const marR = first.frame ? clamp(Math.round((first.W - first.frame.right) * 20), 720, 2160) : 1080;
  const contentW = Math.max(2000, pgW - marL - marR);
  const media = [], body = [];
  let relId = 1, docPr = 1;

  const runXml = r => {
    const parts = r.t.split('\t');
    return parts.map((seg, k) => {
      const rpr = `<w:rPr><w:rFonts w:ascii="${r.f}" w:hAnsi="${r.f}" w:cs="${r.f}"/>${r.b ? '<w:b/><w:bCs/>' : ''}${r.i ? '<w:i/><w:iCs/>' : ''}<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/></w:rPr>`;
      return (k ? `<w:r>${rpr}<w:tab/></w:r>` : '') + (seg ? `<w:r>${rpr}<w:t xml:space="preserve">${esc(seg)}</w:t></w:r>` : '');
    }).join('');
  };
  const mergeRuns = runs => {
    const out = [];
    for (const r of runs) { const l = out[out.length - 1]; if (l && l.b === r.b && l.i === r.i && l.size === r.size && l.f === r.f) l.t += r.t; else out.push({ ...r }); }
    return out;
  };
  const pXml = (runs, o) => {
    const ppr = (o.style ? `<w:pStyle w:val="${o.style}"/>` : '') + (o.keep ? '<w:keepNext/>' : '') +
      `<w:spacing w:before="${o.before || 0}" w:after="${o.after || 0}" w:line="${o.line || 252}" w:lineRule="auto"/>` +
      ((o.left || o.hanging) ? `<w:ind w:left="${o.left || 0}"${o.hanging ? ` w:hanging="${o.hanging}"` : ''}/>` : '') + (o.jc ? `<w:jc w:val="${o.jc}"/>` : '');
    return `<w:p><w:pPr>${ppr}</w:pPr>${runs.map(runXml).join('')}</w:p>`;
  };
  const imageXml = (im, wEmu, hEmu, jc) => {
    const id = 'rIdImg' + (relId++), file = `img${media.length + 1}.${im.ext}`, pid = docPr++;
    media.push({ id, file, bytes: im.bytes });
    return `<w:p><w:pPr><w:spacing w:before="60" w:after="60"/>${jc ? `<w:jc w:val="${jc}"/>` : ''}</w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${wEmu}" cy="${hEmu}"/><wp:docPr id="${pid}" name="Picture ${pid}" descr="Picture from the PDF"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${pid}" name="${file}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${wEmu}" cy="${hEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  };
  const fitEmu = (w, h, maxWemu, maxHemu) => { let W = Math.min(w, maxWemu), H = Math.round(h * W / w); if (H > maxHemu) { H = maxHemu; W = Math.round(w * H / h); } return [Math.max(1, Math.round(W)), Math.max(1, H)]; };

  pages.forEach((pg, pi) => {
    if (pi > 0) body.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>');
    if (pg.picture) {                                                               // exact-look mode
      const p = pg.picture, [w, h] = fitEmu(p.width, p.height, contentW * 635, (pgH - 1440) * 635);
      body.push(imageXml({ bytes: p.bytes, ext: 'jpg' }, w, h, 'center')); return;
    }
    if (pg.paras) {                                                                 // OCR text
      pg.paras.forEach(p => {
        const q = typeof p === 'string' ? { text: p, size: 11, style: '', jc: '', left: 0, before: 0 } : p;
        body.push(pXml([{ t: q.text, b: !!q.style, i: false, size: q.size, f: 'Calibri' }], { style: q.style, keep: !!q.style, before: q.style ? Math.max(q.before, 120) : q.before, after: q.style ? 60 : 100, line: q.style ? 240 : 264, jc: q.jc, left: q.bullet ? Math.max(q.left, 360) + 360 : q.left, hanging: q.bullet ? 360 : 0 }));
      });
      return;
    }
    const frame = pg.frame; let prevBottom = null;
    for (const b of pg.blocks) {
      const before = (size) => { if (prevBottom == null) return 0; const extra = b.y - prevBottom - size * 1.15; return extra > size * 0.35 ? clamp(Math.round(extra * 20), 0, 720) : 0; };
      if (b.kind === 'img') {
        if (mode === 'text') continue;
        const wPt = b.box.x1 - b.box.x0, hPt = b.box.y1 - b.box.y0, mid = (b.box.x0 + b.box.x1) / 2;
        const [w, h] = fitEmu(wPt * 12700, hPt * 12700, contentW * 635, (pgH - 1440) * 635 * 0.9);
        const centered = Math.abs(mid - (frame.left + frame.right) / 2) < frame.width * 0.06;
        const right = !centered && b.box.x0 > frame.left + frame.width * 0.55;
        body.push(imageXml(b.enc, w, h, centered ? 'center' : right ? 'right' : ''));
        prevBottom = b.yEnd; continue;
      }
      if (b.kind === 'table') {
        const nCols = b.rows[0].segs.length, starts = b.rows[0].segs.map(s => s.x);
        const lastRight = Math.max(...b.rows.map(r => r.right));
        let widths = starts.map((x, k) => Math.max(400, Math.round(((k < nCols - 1 ? starts[k + 1] : lastRight + 8) - x) * 20)));
        const total = widths.reduce((a, c) => a + c, 0); if (total > contentW) widths = widths.map(w => Math.floor(w * contentW / total));
        const cells = b.rows.flatMap(r => r.segs.map(s => s.text.length)), avg = cells.reduce((a, c) => a + c, 0) / cells.length;
        const grid = b.rows.length >= 3 && avg <= 40;
        const brd = grid ? ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join('') : ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="nil"/>`).join('');
        const trs = b.rows.map(r => `<w:tr>${r.segs.map((s, k) => `<w:tc><w:tcPr><w:tcW w:w="${widths[k]}" w:type="dxa"/></w:tcPr>${pXml(mergeRuns(s.runs), { line: 240 })}</w:tc>`).join('')}</w:tr>`).join('');
        body.push(`<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, c) => a + c, 0)}" w:type="dxa"/><w:tblBorders>${brd}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${trs}</w:tbl>`);
        body.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="120" w:lineRule="exact"/></w:pPr></w:p>');
        prevBottom = b.yEnd; continue;
      }
      /* paragraph */
      const lines = b.lines, size = lines[0].size;
      let runs = [];
      lines.forEach((ln, k) => {
        const lr = ln.segs.flatMap((s, si) => (si ? [{ t: '\t', b: false, i: false, size: s.runs[0].size, f: s.runs[0].f }] : []).concat(s.runs.map(r => ({ ...r }))));
        if (k > 0 && runs.length) {
          const prevRun = runs[runs.length - 1];
          if (/[A-Za-z]-$/.test(prevRun.t) && /^[a-z]/.test(lr[0].t)) prevRun.t = prevRun.t.slice(0, -1);        // rejoin hyphenated words
          else prevRun.t += ' ';
        }
        runs = runs.concat(lr);
      });
      runs = mergeRuns(runs);
      const text = runs.map(r => r.t).join('');
      const bold = runs.every(r => r.b || !r.t.trim());
      const rel = size / pg.bodySize;
      let style = '';
      if (text.length < 140) { if ((bold || rel >= 1.6) && rel >= 1.6) style = 'Heading1'; else if (bold && rel >= 1.25) style = 'Heading2'; else if (bold && rel >= 1.08) style = 'Heading3'; }
      const isBullet = !style && WC_BULLET.test(text);
      if (isBullet) { const m = text.match(/^\s*([\-–—*·∙▪◦■□▫‣●]|•)\s+/); if (m) runs[0].t = runs[0].t.replace(/^\s*[^\s]+\s+/, '•\t'); else runs[0].t = runs[0].t.replace(/^\s+/, '').replace(/^(\S+)\s+/, '$1\t'); }
      const centerMid = (b.left + b.right) / 2, fm = (frame.left + frame.right) / 2;
      let jc = '';
      if (Math.abs(centerMid - fm) < frame.width * 0.035 && (b.left - frame.left) > frame.width * 0.06 && (frame.right - b.right) > frame.width * 0.06) jc = 'center';
      else if (b.right >= frame.right - W_TOL(pg) && (b.left - frame.left) > frame.width * 0.3) jc = 'right';
      const indent = jc ? 0 : Math.max(0, Math.round((b.left - frame.left) * 20));
      body.push(pXml(runs, { style, keep: !!style, before: style ? Math.max(before(size), 120) : before(size), after: style ? 60 : 0, left: isBullet ? Math.max(indent, 360) + 360 : (indent > 200 ? indent : 0), hanging: isBullet ? 360 : 0, jc, line: style ? 240 : 252 }));
      prevBottom = b.yEnd;
    }
  });
  if (!body.length) body.push('<w:p/>');

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const HD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const documentXml = `${HD}<w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="${pgW}" w:h="${pgH}"/><w:pgMar w:top="1080" w:right="${marR}" w:bottom="1080" w:left="${marL}" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const hs = (id, name, sz) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:outlineLvl w:val="${id.slice(-1) - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/></w:rPr></w:style>`;
  const stylesXml = `${HD}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${hs('Heading1', 'heading 1', 36)}${hs('Heading2', 'heading 2', 30)}${hs('Heading3', 'heading 3', 26)}</w:styles>`;
  const types = `${HD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
  const rels = `${HD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const docRels = `${HD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media.map(m => `<Relationship Id="${m.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.file}"/>`).join('')}</Relationships>`;
  const files = [
    { name: '[Content_Types].xml', data: enc.encode(types) }, { name: '_rels/.rels', data: enc.encode(rels) },
    { name: 'word/document.xml', data: enc.encode(documentXml) }, { name: 'word/_rels/document.xml.rels', data: enc.encode(docRels) },
    { name: 'word/styles.xml', data: enc.encode(stylesXml) }
  ];
  media.forEach(m => files.push({ name: 'word/media/' + m.file, data: m.bytes }));
  return zipStore(files, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}
const W_TOL = pg => pg.W * 0.02;

/* ---------------------------------------------------------------- tool: PDF to Word */
async function pdfToWord() {
  const file = state.files[0].file, mode = $('o_mode').value;
  const pdf = await openPdf(file), out = []; let chars = 0, imgOps = 0, tables = 0, pics = 0;
  try {
    const pages = pagesFromInput($('o_pages').value, pdf.numPages);
    for (let i = 0; i < pages.length; i++) {
      setProgress(i / pages.length * 90, `Reading page ${pages[i]} (${i + 1} of ${pages.length})`); await tick();
      const page = await pdf.getPage(pages[i]);
      if (mode === 'pictures') {
        const r = await renderPageJpeg(page, 150, 0.9);
        out.push({ W: r.ptW, H: r.ptH, picture: { bytes: r.bytes, width: r.width, height: r.height } });
      } else {
        const a = await wcAnalysePage(page, mode === 'edit');
        chars += a.chars; imgOps += a.imageOps; out.push(a);
        a.blocks.forEach(b => { if (b.kind === 'table') tables++; if (b.kind === 'img') pics++; });
      }
      page.cleanup();
    }
  } finally { pdf.destroy(); }
  if (mode !== 'pictures' && chars === 0) {
    throw new Error(imgOps
      ? 'This PDF is scanned: its pages are pictures with no text inside. Use “Scanned PDF to Word” to turn them into editable text, or choose “Exact look” here.'
      : 'No text was found in this PDF.');
  }
  setProgress(95, 'Building Word file…'); await tick();
  const blob = wcBuildDocx(out, mode);
  const s = await save(blob, baseName(file.name) + '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const extra = mode === 'edit' ? ` Found ${tables} table${tables === 1 ? '' : 's'} and ${pics} picture${pics === 1 ? '' : 's'}.` : '';
  return { message: `Converted ${out.length} page${out.length > 1 ? 's' : ''} (${formatBytes(blob.size)}).${extra} ${savedMsg(s)}`, saved: s,
    note: mode === 'pictures' ? 'Pages are pictures, so the text cannot be edited.' : 'Complex layouts are approximated, so check the document before sending it.' };
}

/* ---------------------------------------------------------------- tool: scanned PDF to Word (OCR) */
/** Turns Tesseract's lines (with sizes and positions) into styled paragraphs. */
function wcOcrParas(data, dpi) {
  const k = dpi / 72, L = [];
  for (const bl of data.blocks || []) for (const pa of bl.paragraphs || []) for (const ln of pa.lines || []) {
    let t = (ln.text || '').replace(/\s+/g, ' ').trim();
    if (!/[A-Za-z0-9]/.test(t)) continue;                                       // table borders, specks
    const h = (ln.rowAttributes && ln.rowAttributes.row_height) || (ln.bbox.y1 - ln.bbox.y0);
    let cells = false;
    if (ln.words && ln.words.length > 1) {                                      // wide gaps = table cells: keep them apart with tabs
      const ws = ln.words.filter(x => (x.text || '').trim()); let s = '';
      ws.forEach((x, i) => { if (i) { const gap = x.bbox.x0 - ws[i - 1].bbox.x1; if (gap > h * 2.2) { s += '\t'; cells = true; } else s += ' '; } s += x.text.trim(); });
      if (cells) t = s;
    }
    L.push({ t, x0: ln.bbox.x0, x1: ln.bbox.x1, y0: ln.bbox.y0, y1: ln.bbox.y1, h, cells });
  }
  if (!L.length) return { paras: [], frame: null };
  const byH = L.slice().sort((a, b) => a.h - b.h), total = L.reduce((n, l) => n + l.t.length, 0);
  let acc = 0, body = byH[0].h; for (const l of byH) { acc += l.t.length; if (acc >= total / 2) { body = l.h; break; } }
  const ref = L.filter(l => l.t.length >= 15), R = ref.length ? ref : L;
  const frame = { left: Math.min(...R.map(l => l.x0)), right: Math.max(...R.map(l => l.x1)) }; frame.width = Math.max(50, frame.right - frame.left);
  const mid = l => (l.y0 + l.y1) / 2, endsSentence = t => /[.!?:;”"')\]]\s*$/.test(t);
  const groups = []; let cur = null;
  for (const l of L) {
    let join = false;
    if (cur) {
      const last = cur.lines[cur.lines.length - 1], hh = Math.max(l.h, last.h), gap = mid(l) - mid(last);
      const full = last.x1 >= frame.right - frame.width * 0.12;
      join = !l.cells && !last.cells && gap > 0 && gap <= hh * 1.8 && Math.abs(l.h - last.h) <= hh * 0.2 && Math.abs(l.x0 - cur.x0) <= hh * 3 && (full || !endsSentence(last.t)) && !/^([*•·¢«°○-]|\d{1,2}[.)])\s/.test(l.t);
    }
    if (join) { cur.lines.push(l); cur.x1 = Math.max(cur.x1, l.x1); } else { cur = { lines: [l], x0: l.x0, x1: l.x1 }; groups.push(cur); }
  }
  const paras = []; let prev = null;
  for (const g of groups) {
    let text = '';
    g.lines.forEach((l, i) => { text = i === 0 ? l.t : (/[A-Za-z]-$/.test(text) && /^[a-z]/.test(l.t) ? text.slice(0, -1) + l.t : text + ' ' + l.t); });
    const h = g.lines.reduce((n, l) => n + l.h, 0) / g.lines.length, rel = h / body;
    let style = '';
    if (text.length < 140) { if (rel >= 1.6) style = 'Heading1'; else if (rel >= 1.25) style = 'Heading2'; else if (rel >= 1.12 && text.length < 80 && !/[.,;]$/.test(text)) style = 'Heading3'; }
    let bullet = false;
    if (!style && /^([*•·¢«°○]|-)\s+\S/.test(text)) { bullet = true; text = '•\t' + text.replace(/^\S+\s+/, ''); }
    const gmid = (g.x0 + g.x1) / 2, fmid = (frame.left + frame.right) / 2;
    let jc = '';
    if (Math.abs(gmid - fmid) < frame.width * 0.035 && g.x0 - frame.left > frame.width * 0.06 && frame.right - g.x1 > frame.width * 0.06) jc = 'center';
    else if (g.x1 >= frame.right - frame.width * 0.02 && g.x0 - frame.left > frame.width * 0.3) jc = 'right';
    const indent = jc ? 0 : Math.round((g.x0 - frame.left) / k * 20);
    const firstY = g.lines[0].y0, extra = prev == null ? 0 : firstY - prev - body * 0.5;
    paras.push({ text, size: style ? Math.round(clampN(11 * rel, 9, 36) * 2) / 2 : 11, style, jc, bullet, left: indent > 200 ? indent : 0, before: extra > body * 0.4 ? clampN(Math.round(extra / k * 20), 0, 720) : 0 });
    prev = g.lines[g.lines.length - 1].y1;
  }
  return { paras, frame: { left: frame.left / k, right: frame.right / k } };
}
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

function optOcr() {
  return `<div class="field"><label for="o_dpi">Reading quality</label><select id="o_dpi"><option value="150">Fast (150 DPI)</option><option value="200" selected>Standard (200 DPI)</option><option value="300">Best (300 DPI, slower)</option></select><span class="hint">Higher quality reads small print better but takes longer. Expect roughly 5–20 seconds per page on a phone.</span></div>
  <div class="field"><label for="o_pages">Pages</label><input id="o_pages" type="text" placeholder="All pages"><span class="hint">Leave empty for every page, or enter e.g. 1-3. Language: English.</span></div>`;
}
function wcLoadScript(src) {
  return new Promise((res, rej) => {
    if (window.Tesseract) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('The text-reading engine could not load. Check that the site files are complete.'));
    document.head.appendChild(s);
  });
}
const wcAbs = p => new URL(p || './', location.href).href;
async function ocrToWord() {
  const file = state.files[0].file, dpi = parseInt($('o_dpi').value);
  setProgress(2, 'Loading the text-reading engine…'); await tick();
  await wcLoadScript(WC_LIB + 'tesseract.min.js');
  const pdf = await openPdf(file); let worker = null; const out = []; let conf = 0, nConf = 0, words = 0;
  try {
    const pages = pagesFromInput($('o_pages').value, pdf.numPages);
    let curPage = 0;
    worker = await Tesseract.createWorker('eng', 1, {
      workerPath: wcAbs(WC_LIB + 'tess-worker.min.js'), corePath: wcAbs(WC_LIB).replace(/\/$/, ''), langPath: wcAbs(WC_LIB).replace(/\/$/, ''), gzip: false,
      logger: m => { if (m.status === 'recognizing text' && pages.length) setProgress(((curPage + m.progress) / pages.length) * 92 + 4, `Reading page ${pages[curPage]} (${curPage + 1} of ${pages.length})… ${Math.round(m.progress * 100)}%`); }
    });
    await worker.setParameters({ tessedit_pageseg_mode: '3', user_defined_dpi: String(dpi) });   // 3 = automatic layout (keeps titles)
    for (curPage = 0; curPage < pages.length; curPage++) {
      setProgress(curPage / pages.length * 92 + 4, `Preparing page ${pages[curPage]}…`); await tick();
      const page = await pdf.getPage(pages[curPage]), base = page.getViewport({ scale: 1 });
      const s = Math.min(dpi / 72, 4096 / Math.max(base.width, base.height)), vp = page.getViewport({ scale: s });
      const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const { data } = await worker.recognize(c, {}, { text: true, blocks: true });
      freeCanvas(c); page.cleanup();
      if (typeof data.confidence === 'number') { conf += data.confidence; nConf++; }
      let st = wcOcrParas(data, s * 72);
      if (!st.paras.length) st = { paras: (data.text || '').split(/\n\s*\n/).map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean).map(t => ({ text: t, size: 11, style: '', jc: '', left: 0, before: 0 })), frame: null };
      words += st.paras.map(p => p.text).join(' ').split(/\s+/).filter(Boolean).length;
      out.push({ W: base.width, H: base.height, paras: st.paras, frame: st.frame });
    }
  } finally { try { if (worker) await worker.terminate(); } catch (e) {} pdf.destroy(); }
  if (!words) throw new Error('No text could be read. The scan may be too faint or blurry. Try “Best (300 DPI)”.');
  setProgress(97, 'Building Word file…'); await tick();
  const blob = wcBuildDocx(out, 'ocr');
  const s = await save(blob, baseName(file.name) + '_ocr.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const avg = nConf ? conf / nConf : 100;
  return { message: `Read ${words} words from ${out.length} page${out.length > 1 ? 's' : ''}. ${savedMsg(s)}`, saved: s,
    note: avg < 70 ? 'The scan was hard to read, so some words may be wrong. Please check the document carefully.' : 'Computers can misread letters, so check names and numbers before using the document.' };
}
