import { drawStroke, drawItems, drawPaper, contentBox } from './draw.js';
import { getBlob, putBlob, uid } from './db.js';
import { srcOf } from './editor.js';

const at = (p) => new URL('../' + p, import.meta.url).href;
const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => b ? ok(b) : no(new Error('The page is too large for this device')), type, q));
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

export async function importPdf(file, nb, tell) {
  const lib = await import('../vendor/pdf.js');
  lib.GlobalWorkerOptions.workerSrc = at('vendor/pdf.worker.js');
  const bytes = await file.arrayBuffer(), keep = bytes.slice(0);
  let doc;
  try { doc = await lib.getDocument({ data: bytes, standardFontDataUrl: at('vendor/standard_fonts/'), wasmUrl: at('vendor/wasm/') }).promise; }
  catch (e) { throw new Error(e.name === 'PasswordException' ? 'This PDF has a password. Save a copy without it, then import that.' : 'This PDF could not be opened.'); }
  const source = await putBlob(new Blob([keep], { type: 'application/pdf' })), pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    tell('Opening page ' + n + ' of ' + doc.numPages);
    const p = await doc.getPage(n), v = p.getViewport({ scale: 96 / 72 });
    const k = Math.min(2.2, 2600 / Math.max(v.width, v.height)), c = canvas(v.width * k, v.height * k);
    await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: p.getViewport({ scale: 96 / 72 * k }) }).promise;
    const bg = await putBlob(await toBlob(c, 'image/jpeg', 0.9)); c.width = c.height = 0;
    pages.push({ id: uid(), nb, strokes: [], items: [], size: 'PDF', paper: 'Plain', box: { w: Math.round(v.width), h: Math.round(v.height) }, bg, pdf: { id: source, n: n - 1, turned: p.rotate !== 0 }, updated: Date.now() });
    p.cleanup();
  }
  (doc.destroy || doc.loadingTask.destroy).call(doc.destroy ? doc : doc.loadingTask);
  return pages;
}
// Large photos are made smaller so notebooks stay quick
export async function shrink(file, max = 2200) {
  let im;
  try { im = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) { im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That picture could not be opened.')); i.src = URL.createObjectURL(file); }); }
  const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, max / Math.max(w, h));
  if (k === 1 && file.size < 3e6 && /png|jpe?g|webp|gif|svg/.test(file.type)) return { blob: file, w: w || 300, h: h || 300 };
  const c = canvas(w * k, h * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return { blob: await toBlob(c, /jpe?g|heic|heif/.test(file.type) ? 'image/jpeg' : 'image/png', 0.88), w: c.width, h: c.height };
}

export async function exportPdf(name, pages, tell) {
  const { PDFDocument, BlendMode } = await import('../vendor/pdf-lib.js');
  const out = await PDFDocument.create(), open = new Map(); out.setTitle(name);
  for (const [n, page] of pages.entries()) {
    tell('Saving page ' + (n + 1) + ' of ' + pages.length);
    const b = contentBox(page) || { x: 0, y: 0, w: 794, h: 1123 };
    if (page.size === 'Infinite') { b.x -= 40; b.y -= 40; b.w += 80; b.h += 80; }
    const k = Math.min(2.5, 5000 / Math.max(b.w, b.h), Math.sqrt(14e6 / (b.w * b.h))), pt = 72 / 96;
    const sheet = out.addPage([b.w * pt, b.h * pt]), all = { x: 0, y: 0, width: b.w * pt, height: b.h * pt };
    const layer = () => { const c = canvas(b.w * k, b.h * k), x = c.getContext('2d'); x.setTransform(k, 0, 0, k, -b.x * k, -b.y * k); return [c, x]; };
    let done = false;
    if (page.pdf && !page.pdf.turned) { // keep the original page, so its text stays sharp and searchable
      try {
        if (!open.has(page.pdf.id)) open.set(page.pdf.id, await PDFDocument.load(await (await getBlob(page.pdf.id)).arrayBuffer()));
        const from = open.get(page.pdf.id).getPage(page.pdf.n), q = from.getCropBox();
        sheet.drawPage(await out.embedPage(from, { left: q.x, bottom: q.y, right: q.x + q.width, top: q.y + q.height }), all); done = true;
      } catch (e) { done = false; }
    }
    if (!done && page.bg) { const g = await getBlob(page.bg), d = await g.arrayBuffer(); sheet.drawImage(g.type === 'image/jpeg' ? await out.embedJpg(d) : await out.embedPng(d), all); done = true; }
    if (!done || page.items.length) {
      const [c, x] = layer();
      if (!done) drawPaper(x, page.paper, b.x, b.y, b.w, b.h, '#FBFAF2');
      await drawItems(x, page.items, srcOf);
      const png = done, d = await (await toBlob(c, png ? 'image/png' : 'image/jpeg', 0.93)).arrayBuffer(); c.width = 0;
      sheet.drawImage(png ? await out.embedPng(d) : await out.embedJpg(d), all);
    }
    if (page.strokes.length) {
      const [c, x] = layer(); page.strokes.forEach((s) => drawStroke(x, s));
      const d = await (await toBlob(c, 'image/png')).arrayBuffer(); c.width = 0;
      sheet.drawImage(await out.embedPng(d), { ...all, blendMode: BlendMode.Multiply });
    }
  }
  return new Blob([await out.save()], { type: 'application/pdf' });
}
