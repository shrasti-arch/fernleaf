// Tap an object in a picture and lift it out as a sticker. The picture never leaves the device.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
let worker, n = 0; const waiting = new Map();
function ask(msg, move) {
  if (!worker) {
    worker = new Worker(new URL('./cutworker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (w) data.error ? w[1](new Error(data.error)) : w[0](data); };
    worker.onerror = (e) => { e.preventDefault(); for (const w of waiting.values()) w[1](new Error('worker')); waiting.clear(); worker.terminate(); worker = null; };
  }
  return new Promise((ok, no) => { const id = ++n; waiting.set(id, [ok, no]); worker.postMessage({ ...msg, id }, move || []); });
}
const TOOLS = [['tap', 'Tap an object'], ['add', 'Brush back'], ['rub', 'Rub out']];
// resolves to { blob, w, h } (the sticker and its part of the picture), or null
export function cutout(dialog, src, first) {
  return new Promise((done) => {
    dialog.innerHTML = `<div class="cropper cutter"><div class="pic"><canvas></canvas></div><p class="tip" role="status">Getting the picture ready…</p><div class="modes">${TOOLS.map((m) => `<button data-mode="${m[0]}">${m[1]}</button>`).join('')}<button data-edge aria-pressed="true">White edge</button></div><div class="foot"><span></span><button class="ghost" data-do="no">Cancel</button><button class="solid" data-do="yes" disabled>Make sticker</button></div></div>`;
    const pic = dialog.querySelector('.pic'), cv = dialog.querySelector('canvas'), tip = dialog.querySelector('.tip'), yes = dialog.querySelector('[data-do=yes]'), img = new Image(), c = cv.getContext('2d');
    let W = 1, H = 1, work, mask, things = [], mode = 'tap', edge = true, ready = false, busy = 0, open = true, result = null, brush = null, pulse = null;
    const total = () => { const o = new Uint8Array(W * H); for (const a of things) for (let i = 0; i < o.length; i++) if (a[i] > o[i]) o[i] = a[i]; return o; };
    const sheet = (a, color) => { const s = canvas(W, H), d = new ImageData(W, H); for (let i = 0; i < a.length; i++) { d.data[i * 4] = color[0]; d.data[i * 4 + 1] = color[1]; d.data[i * 4 + 2] = color[2]; d.data[i * 4 + 3] = a[i]; } s.getContext('2d').putImageData(d, 0, 0); return s; };
    const bounds = (a) => { let l = W, t = H, r = -1, d = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[y * W + x] > 40) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > d) d = y; } return r < 0 ? null : { x: l, y: t, w: r - l + 1, h: d - t + 1 }; };
    const ring = (g, s, r, x, y, w, h) => { for (let k = 0; k < 24; k++) g.drawImage(s, x + Math.cos(k * Math.PI / 12) * r, y + Math.sin(k * Math.PI / 12) * r, w, h); };
    const paint = () => {
      const w = cv.width, h = cv.height; c.clearRect(0, 0, w, h); c.drawImage(img, 0, 0, w, h); if (!mask) return;
      const white = sheet(mask, [255, 255, 255]), lift = canvas(w, h), g = lift.getContext('2d'); g.drawImage(white, 0, 0, w, h); g.globalCompositeOperation = 'source-in'; g.drawImage(img, 0, 0, w, h);
      c.fillStyle = 'rgba(24,33,27,.62)'; c.fillRect(0, 0, w, h); ring(c, white, Math.max(w, h) * (edge ? 0.0085 : 0.003), 0, 0, w, h); c.drawImage(lift, 0, 0);
    };
    const say = () => { const some = !!(mask && bounds(mask)); yes.disabled = !some; dialog.querySelectorAll('[data-mode]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.mode === mode); b.disabled = b.dataset.mode !== 'tap' && !some; }); dialog.querySelector('[data-edge]').setAttribute('aria-pressed', edge);
      tip.textContent = busy ? 'Finding the edges…' : !ready ? 'Getting the picture ready…' : mode === 'add' ? 'Brush over anything that is missing' : mode === 'rub' ? 'Rub over anything you do not want' : some ? 'Tap another object to add it, or tap this one to leave it out' : 'Tap the object you want to keep'; };
    const refresh = () => { mask = things.length ? total() : null; paint(); say(); };
    const tap = async (x, y) => {
      const i = clamp(Math.floor(y * H), 0, H - 1) * W + clamp(Math.floor(x * W), 0, W - 1), k = things.findIndex((a) => a[i] > 127); if (k >= 0) { things.splice(k, 1); return refresh(); }
      busy++; say(); let a = null; try { a = (await ask({ x, y })).a; } catch (e) { /* said below */ } busy--; if (!open) return;
      if (a) { things.push(a); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* not allowed */ } refresh(); } else { say(); tip.textContent = 'No clear object there. Tap nearer its middle, or use Crop and Draw around.'; }
    };
    const fit = () => { const mw = Math.min(dialog.clientWidth - 40, 900), mh = Math.max(160, innerHeight - 270), k = Math.min(mw / img.naturalWidth, mh / img.naturalHeight), w = Math.round(img.naturalWidth * k) || 200, h = Math.round(img.naturalHeight * k) || 200, d = Math.min(2, devicePixelRatio || 1); pic.style.width = w + 'px'; pic.style.height = h + 'px'; cv.width = w * d; cv.height = h * d; paint(); };
    const at = (e) => { const q = cv.getBoundingClientRect(); return [(e.clientX - q.left) / q.width, (e.clientY - q.top) / q.height]; };
    const dab = (x, y) => { // a soft round brush
      const r = Math.max(W, H) * 0.022, a = things[0]; for (let j = Math.max(0, Math.floor(y - r)); j < Math.min(H, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(W, x + r); i++) { const q = clamp((r - Math.hypot(i - x, j - y)) / (r * 0.25), 0, 1) * 255, k = j * W + i; a[k] = mode === 'add' ? Math.max(a[k], q) : Math.min(a[k], 255 - q); }
    };
    const stroke = (e) => { const [x, y] = at(e).map((v, k) => v * (k ? H : W)), s = Math.max(1, Math.ceil(Math.hypot(x - brush[0], y - brush[1]) / 5)); for (let k = 1; k <= s; k++) dab(brush[0] + (x - brush[0]) * k / s, brush[1] + (y - brush[1]) * k / s); brush = [x, y]; if (!pulse) pulse = requestAnimationFrame(() => { pulse = null; mask = things[0]; paint(); }); };
    cv.onpointerdown = (e) => { e.preventDefault(); if (!ready || busy) return; const [x, y] = at(e); if (mode === 'tap') return void tap(x, y); cv.setPointerCapture(e.pointerId); things = [total()]; brush = [x * W, y * H]; stroke(e); };
    cv.onpointermove = (e) => { if (brush) stroke(e); };
    cv.onpointerup = cv.onpointercancel = () => { if (brush) { brush = null; say(); } };
    const make = async () => { // the object alone, at the full size of the picture
      const b = bounds(mask), k = Math.min(img.naturalWidth / W, 1400 / Math.max(b.w, b.h)), r = edge ? Math.max(b.w, b.h) * k * 0.022 : 0, p = Math.ceil(r) + 2, w = Math.round(b.w * k) + p * 2, h = Math.round(b.h * k) + p * 2, white = sheet(mask, [255, 255, 255]), x = p - b.x * k, y = p - b.y * k;
      const lift = canvas(w, h), g = lift.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(white, x, y, W * k, H * k); g.globalCompositeOperation = 'source-in'; g.drawImage(img, x, y, W * k, H * k);
      const out = canvas(w, h), o = out.getContext('2d'); if (r) ring(o, white, r, x, y, W * k, H * k); o.drawImage(lift, 0, 0);
      return { blob: await new Promise((ok) => out.toBlob(ok, 'image/png')), ratio: h / w, x: (b.x + b.w / 2) / W, y: (b.y + b.h / 2) / H, w: w / k / W };
    };
    dialog.onclick = async (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.mode) { mode = t.dataset.mode; say(); } if ('edge' in t.dataset) { edge = !edge; paint(); say(); }
      if (t.dataset.do === 'no') dialog.close(); if (t.dataset.do === 'yes') { yes.disabled = true; result = await make(); dialog.close(); }
    };
    addEventListener('resize', fit);
    dialog.addEventListener('close', () => { open = false; removeEventListener('resize', fit); dialog.innerHTML = ''; done(result); }, { once: true });
    img.onerror = () => dialog.close();
    img.onload = async () => {
      const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)); W = Math.max(1, Math.round(img.naturalWidth * k)); H = Math.max(1, Math.round(img.naturalHeight * k)); fit(); say();
      work = canvas(W, H); const g = work.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, W, H);
      const slow = setTimeout(() => { if (open && !ready) tip.textContent = 'Getting ready. The first time takes a little longer…'; }, 2500);
      try { const b = await createImageBitmap(work); await ask({ open: b }, [b]); ready = true; clearTimeout(slow); if (!open) return; say(); if (first) tap(first[0], first[1]); }
      catch (e) { clearTimeout(slow); if (!open) return; tip.textContent = navigator.onLine ? 'Cutting out did not start. Please close this and try again.' : 'The first time needs internet. After that it works offline.'; }
    };
    dialog.showModal(); img.src = src;
  });
}
