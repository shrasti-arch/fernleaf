// Tap an object in a picture and lift it out as a sticker. The picture never leaves the device.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
let worker, n = 0, going = null; const waiting = new Map(), watchers = new Set(); let share = 0;
const SIZES = [['engine', 2880377], ['model', 4237622]], ALL = SIZES.reduce((a, s) => a + s[1], 0);
function stop(text) { for (const w of waiting.values()) w[1](new Error(text)); waiting.clear(); if (worker) worker.terminate(); worker = going = null; }
function ask(msg, move, early, limit) {
  return new Promise((ok, no) => { const id = ++n, t = limit && setTimeout(() => stop('slow'), limit), end = (f) => (v) => { clearTimeout(t); f(v); }; waiting.set(id, [end(ok), end(no), early]); worker.postMessage({ ...msg, id }, move || []); });
}
async function part(name, from) { // one half of the tool, counting what has arrived
  const halt = new AbortController(); let t; const wait = () => { clearTimeout(t); t = setTimeout(() => halt.abort(), 25000); }; wait();
  try {
    const r = await fetch(new URL('../cutout/' + name + '.gz', import.meta.url), { signal: halt.signal }); if (!r.ok) throw new Error('missing');
    const read = r.body.getReader(), list = []; for (;;) { const { done, value } = await read.read(); if (done) break; wait(); list.push(value); share += value.length; for (const f of watchers) f(); }
    if (list[0][0] !== 0x1f) return await new Blob(list).arrayBuffer(); // a server that unpacked it on the way
    return await new Response(new Blob(list).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  } finally { clearTimeout(t); }
}
export function getReady() { // fetches the tool (once, then it is kept on the device) and starts it
  if (going) return going; share = 0;
  return going = (async () => {
    const [engine, model] = await Promise.all(SIZES.map((s) => part(s[0])));
    worker = new Worker(new URL('./cutworker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { const w = waiting.get(data.id); if (!w) return; if (data.early) return w[2] && w[2](data.early); waiting.delete(data.id); if (data.error) w[1](new Error(data.error)); else w[0](data); };
    worker.onerror = (e) => { e.preventDefault(); stop('engine: ' + (e.message || '')); };
    await ask({ engine, model }, [engine, model], null, 60000);
  })().catch((e) => { const w = e; stop('start'); throw w; });
}
const TOOLS = [['tap', 'Tap or circle'], ['add', 'Brush back'], ['rub', 'Rub out']];
// resolves to { blob, w, h } (the sticker and its part of the picture), or null
export function cutout(dialog, src, first) {
  return new Promise((done) => {
    dialog.innerHTML = `<div class="cropper cutter"><div class="pic"><canvas></canvas></div><p class="tip" role="status">Getting ready…</p><progress max="1" value="0" hidden></progress><div class="modes">${TOOLS.map((m) => `<button data-mode="${m[0]}">${m[1]}</button>`).join('')}<button data-edge aria-pressed="true">White edge</button></div><div class="modes sizes"><button data-size="-1">Smaller piece</button><button data-size="1">Bigger piece</button></div><div class="foot"><button class="ghost" data-do="again" hidden>Try again</button><span></span><button class="ghost" data-do="no">Cancel</button><button class="solid" data-do="yes" disabled>Make sticker</button></div></div>`;
    const pic = dialog.querySelector('.pic'), cv = dialog.querySelector('canvas'), tip = dialog.querySelector('.tip'), yes = dialog.querySelector('[data-do=yes]'), img = new Image(), c = cv.getContext('2d');
    let W = 1, H = 1, work, mask, things = [], mode = 'tap', edge = true, ready = false, busy = 0, open = true, result = null, brush = null, noose = null, pulse = null;
    const total = () => { const o = new Uint8Array(W * H); for (const { a } of things.map((t) => ({ a: t.a[t.pick] }))) for (let i = 0; i < o.length; i++) if (a[i] > o[i]) o[i] = a[i]; return o; };
    const sheet = (a, color) => { const s = canvas(W, H), d = new ImageData(W, H); for (let i = 0; i < a.length; i++) { d.data[i * 4] = color[0]; d.data[i * 4 + 1] = color[1]; d.data[i * 4 + 2] = color[2]; d.data[i * 4 + 3] = a[i]; } s.getContext('2d').putImageData(d, 0, 0); return s; };
    const bounds = (a) => { let l = W, t = H, r = -1, d = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[y * W + x] > 40) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > d) d = y; } return r < 0 ? null : { x: l, y: t, w: r - l + 1, h: d - t + 1 }; };
    const ring = (g, s, r, x, y, w, h) => { for (let k = 0; k < 24; k++) g.drawImage(s, x + Math.cos(k * Math.PI / 12) * r, y + Math.sin(k * Math.PI / 12) * r, w, h); };
    const paint = () => {
      const w = cv.width, h = cv.height; c.clearRect(0, 0, w, h); c.drawImage(img, 0, 0, w, h); if (!mask) return;
      const white = sheet(mask, [255, 255, 255]), lift = canvas(w, h), g = lift.getContext('2d'); g.drawImage(white, 0, 0, w, h); g.globalCompositeOperation = 'source-in'; g.drawImage(img, 0, 0, w, h);
      c.fillStyle = 'rgba(24,33,27,.62)'; c.fillRect(0, 0, w, h); ring(c, white, Math.max(w, h) * (edge ? 0.0085 : 0.003), 0, 0, w, h); c.drawImage(lift, 0, 0);
    };
    const say = () => { const some = !!(mask && bounds(mask)); yes.disabled = !some || busy > 0; dialog.querySelectorAll('[data-mode]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.mode === mode); b.disabled = b.dataset.mode !== 'tap' && (!some || busy > 0); }); const last = things[things.length - 1]; dialog.querySelector('.sizes').hidden = !last || last.a.length < 2 || mode !== 'tap' || busy > 0; dialog.querySelectorAll('[data-size]').forEach((b) => { b.disabled = !last || !last.a[last.pick + +b.dataset.size]; }); dialog.querySelector('[data-edge]').setAttribute('aria-pressed', edge);
      tip.textContent = busy ? (some ? 'Looking closer…' : 'Finding the edges…') : !ready ? 'Getting ready…' : mode === 'add' ? 'Brush over anything that is missing' : mode === 'rub' ? 'Rub over anything you do not want' : some ? 'Tap another to add it, or this one to leave it out' : 'Tap an object, or draw a loop around it'; };
    const refresh = () => { mask = things.length ? total() : null; paint(); say(); };
    const tap = async (x, y, line) => {
      if (!line) { const i = clamp(Math.floor(y * H), 0, H - 1) * W + clamp(Math.floor(x * W), 0, W - 1), k = things.findIndex((t) => t.a[t.pick][i] > 127); if (k >= 0) { things.splice(k, 1); return refresh(); } }
      busy++; say(); let a = null, bad = null; const held = things.slice(); try { a = await ask(line ? { line } : { x, y }, null, (m) => { if (open) { things = held.concat({ a: [m], pick: 0 }); refresh(); } }, 60000); } catch (e) { bad = e; } busy--; if (!open) return; things = held; if (bad) return fail(bad);
      if (a.a) { things.push({ a: a.a, pick: a.pick }); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* not allowed */ } refresh(); } else { refresh(); tip.textContent = 'No clear object there. Draw a loop around it instead.'; }
    };
    const fit = () => { const mw = Math.min(dialog.clientWidth - 40, 900), mh = Math.max(160, innerHeight - 270), k = Math.min(mw / img.naturalWidth, mh / img.naturalHeight), w = Math.round(img.naturalWidth * k) || 200, h = Math.round(img.naturalHeight * k) || 200, d = Math.min(2, devicePixelRatio || 1); pic.style.width = w + 'px'; pic.style.height = h + 'px'; cv.width = w * d; cv.height = h * d; paint(); };
    const at = (e) => { const q = cv.getBoundingClientRect(); return [(e.clientX - q.left) / q.width, (e.clientY - q.top) / q.height]; };
    const dab = (x, y) => { // a soft round brush
      const r = Math.max(W, H) * 0.022, a = things[0].a[0]; for (let j = Math.max(0, Math.floor(y - r)); j < Math.min(H, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(W, x + r); i++) { const q = clamp((r - Math.hypot(i - x, j - y)) / (r * 0.25), 0, 1) * 255, k = j * W + i; a[k] = mode === 'add' ? Math.max(a[k], q) : Math.min(a[k], 255 - q); }
    };
    const stroke = (e) => { const [x, y] = at(e).map((v, k) => v * (k ? H : W)), s = Math.max(1, Math.ceil(Math.hypot(x - brush[0], y - brush[1]) / 5)); for (let k = 1; k <= s; k++) dab(brush[0] + (x - brush[0]) * k / s, brush[1] + (y - brush[1]) * k / s); brush = [x, y]; if (!pulse) pulse = requestAnimationFrame(() => { pulse = null; mask = things[0].a[0]; paint(); }); };
    cv.onpointerdown = (e) => { e.preventDefault(); if (!ready || busy) return; const [x, y] = at(e); cv.setPointerCapture(e.pointerId); if (mode === 'tap') { noose = [x, y]; return; } things = [{ a: [total()], pick: 0 }]; brush = [x * W, y * H]; stroke(e); };
    const far = () => { const w = cv.clientWidth, h = cv.clientHeight; let m = 0; for (let i = 2; i < noose.length; i += 2) m = Math.max(m, Math.hypot((noose[i] - noose[0]) * w, (noose[i + 1] - noose[1]) * h)); return m; };
    cv.onpointermove = (e) => {
      if (brush) return stroke(e); if (!noose) return; const [x, y] = at(e); noose.push(clamp(x, 0, 1), clamp(y, 0, 1)); if (far() < 12) return;
      if (!pulse) pulse = requestAnimationFrame(() => { pulse = null; paint(); if (!noose) return; const w = cv.width, h = cv.height; c.save(); c.lineCap = c.lineJoin = 'round'; for (const [col, wide] of [['rgba(24,33,27,.45)', 8], ['#fff', 4]]) { c.strokeStyle = col; c.lineWidth = wide; c.beginPath(); for (let i = 0; i < noose.length; i += 2) c[i ? 'lineTo' : 'moveTo'](noose[i] * w, noose[i + 1] * h); c.stroke(); } c.restore(); });
    };
    cv.onpointerup = cv.onpointercancel = (e) => {
      if (noose) { const l = noose, loop = far() > 24 && l.length > 12; noose = null; if (e.type === 'pointercancel') return paint(); return void (loop ? tap(0, 0, l) : tap(l[0], l[1])); }
 if (brush) { brush = null; say(); } };
    const make = async () => { // the object alone, at the full size of the picture
      const b = bounds(mask), k = Math.min(img.naturalWidth / W, 1400 / Math.max(b.w, b.h)), r = edge ? Math.max(b.w, b.h) * k * 0.022 : 0, p = Math.ceil(r) + 2, w = Math.round(b.w * k) + p * 2, h = Math.round(b.h * k) + p * 2, white = sheet(mask, [255, 255, 255]), x = p - b.x * k, y = p - b.y * k;
      const lift = canvas(w, h), g = lift.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(white, x, y, W * k, H * k); g.globalCompositeOperation = 'source-in'; g.drawImage(img, x, y, W * k, H * k);
      const out = canvas(w, h), o = out.getContext('2d'); if (r) ring(o, white, r, x, y, W * k, H * k); o.drawImage(lift, 0, 0);
      return { blob: await new Promise((ok) => out.toBlob(ok, 'image/png')), ratio: h / w, x: (b.x + b.w / 2) / W, y: (b.y + b.h / 2) / H, w: w / k / W };
    };
    dialog.onclick = async (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.mode) { mode = t.dataset.mode; say(); } if (t.dataset.size) { things[things.length - 1].pick += +t.dataset.size; refresh(); } if (t.dataset.do === 'again') start(); if ('edge' in t.dataset) { edge = !edge; paint(); say(); }
      if (t.dataset.do === 'no') dialog.close(); if (t.dataset.do === 'yes') { yes.disabled = true; result = await make(); dialog.close(); }
    };
    addEventListener('resize', fit);
    dialog.addEventListener('close', () => { open = false; removeEventListener('resize', fit); dialog.innerHTML = ''; done(result); }, { once: true });
    img.onerror = () => dialog.close();
    img.onload = async () => {
      const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)); W = Math.max(1, Math.round(img.naturalWidth * k)); H = Math.max(1, Math.round(img.naturalHeight * k)); fit(); say();
      work = canvas(W, H); const g = work.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, W, H);
      start();
    };
    const bar = dialog.querySelector('progress'), again = dialog.querySelector('[data-do=again]');
    const meter = () => { const q = Math.min(1, share / ALL); bar.hidden = ready || q >= 1; bar.value = q; if (!ready) tip.textContent = q < 1 ? 'Downloading the cut-out tool, only this once: ' + Math.round(q * 100) + '%' : 'Looking at your picture…'; };
    const fail = (e) => { console.warn('cut-out:', e); ready = false; bar.hidden = true; again.hidden = false; tip.textContent = !navigator.onLine ? 'This needs internet the first time. Connect, then try again.' : e.name === 'AbortError' || e.name === 'TypeError' || e.message === 'missing' ? 'The download stopped. Check your internet, then try again.' : e.message === 'slow' ? 'This is taking too long on this device. Try again, or use Crop and Draw around.' : 'The cut-out tool could not start on this device (' + e.message.slice(0, 80) + ').'; };
    const start = async () => {
      again.hidden = true; watchers.add(meter); const t = setTimeout(meter, 400);
      try { await getReady(); if (!open) return; tip.textContent = 'Looking at your picture…'; bar.hidden = true; const b = await createImageBitmap(work); await ask({ open: b }, [b], null, 60000); ready = true; if (!open) return; say(); if (first) { tap(first[0], first[1]); first = null; } }
      catch (e) { if (open) fail(e); } finally { clearTimeout(t); watchers.delete(meter); }
    };
    dialog.showModal(); img.src = src;
  });
}
