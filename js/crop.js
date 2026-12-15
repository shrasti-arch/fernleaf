// Crops a picture without losing the rest of it: only the chosen part is remembered, so it can be changed later.
const PAD = 26, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), r4 = (v) => Math.round(v * 1e4) / 1e4;
const MODES = [['rect', 'Freeform', '<path d="M6 2v12h12M2 6h12v12"/>'], ['square', 'Square', '<rect x="4" y="4" width="12" height="12" rx="1"/>'], ['circle', 'Circle', '<circle cx="10" cy="10" r="6.5"/>'], ['free', 'Draw around', '<path d="M4 12C2 6 8 2 12 5s6 2 5 6-5 2-7 5-5 0-6-4z" stroke-dasharray="2.5 3"/>']];
export function crop(dialog, src, was) {
  return new Promise((ok) => {
    dialog.innerHTML = `<div class="cropper"><div class="pic"><img alt="Picture to crop" draggable="false"><canvas></canvas></div><p class="tip"></p><div class="modes">${MODES.map((m) => `<button data-mode="${m[0]}"><svg viewBox="0 0 20 20">${m[2]}</svg>${m[1]}</button>`).join('')}</div><div class="foot"><button class="ghost" data-do="all">Whole picture</button><span></span><button class="ghost" data-do="no">Cancel</button><button class="solid" data-do="yes">Done</button></div></div>`;
    const pic = dialog.querySelector('.pic'), img = dialog.querySelector('img'), cv = dialog.querySelector('canvas'), tip = dialog.querySelector('.tip');
    let mode = was ? (was.s === 'circle' ? 'circle' : was.s === 'free' ? 'free' : 'rect') : 'rect', b = was ? { x: was.x, y: was.y, w: was.w, h: was.h } : { x: 0, y: 0, w: 1, h: 1 }, line = was && was.p ? was.p.map((v, i) => i % 2 ? was.y + v * was.h : was.x + v * was.w) : null, grab = null, W = 1, H = 1, result = null;
    const even = () => { // the largest square that fits where the box is now
      const s = Math.min(b.w * W, b.h * H), cx = (b.x + b.w / 2) * W, cy = (b.y + b.h / 2) * H; b = { w: s / W, h: s / H, x: clamp((cx - s / 2) / W, 0, 1 - s / W), y: clamp((cy - s / 2) / H, 0, 1 - s / H) };
    };
    const draw = () => {
      const c = cv.getContext('2d'), k = cv.width / (W + PAD * 2), x = b.x * W, y = b.y * H, w = b.w * W, h = b.h * H; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.setTransform(k, 0, 0, k, PAD * k, PAD * k);
      c.fillStyle = 'rgba(24,33,27,.58)'; c.beginPath(); c.rect(0, 0, W, H);
      if (mode === 'free') { if (line && line.length > 5) { for (let i = 0; i < line.length; i += 2) c[i ? 'lineTo' : 'moveTo'](line[i] * W, line[i + 1] * H); c.closePath(); } else c.beginPath(); }
      else if (mode === 'circle') c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7); else c.rect(x, y, w, h);
      c.fill('evenodd'); c.strokeStyle = '#fff'; c.lineWidth = 2;
      if (mode === 'free') { if (line) { c.beginPath(); for (let i = 0; i < line.length; i += 2) c[i ? 'lineTo' : 'moveTo'](line[i] * W, line[i + 1] * H); if (!grab) c.closePath(); c.stroke(); } return; }
      if (mode === 'circle') { c.beginPath(); c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7); c.stroke(); c.globalAlpha = 0.5; } c.strokeRect(x, y, w, h); c.globalAlpha = 1;
      c.fillStyle = '#fff'; c.shadowColor = 'rgba(24,33,27,.55)'; c.shadowBlur = 5 * k; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { c.beginPath(); c.arc(x + i * w, y + j * h, 8, 0, 7); c.fill(); }
      if (mode === 'rect') for (const [i, j] of [[0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]]) { c.beginPath(); c.arc(x + i * w, y + j * h, 5.5, 0, 7); c.fill(); }
      c.shadowBlur = 0;
    };
    const show = () => { dialog.querySelectorAll('[data-mode]').forEach((e) => e.setAttribute('aria-pressed', e.dataset.mode === mode)); tip.textContent = mode === 'free' ? 'Draw around the part you want to keep' : 'Drag the corners, or drag inside to move'; draw(); };
    const fit = () => { const mw = Math.min(dialog.clientWidth - 40, 900), mh = Math.max(160, innerHeight - 270), k = Math.min(mw / img.naturalWidth, mh / img.naturalHeight); W = Math.round(img.naturalWidth * k) || 200; H = Math.round(img.naturalHeight * k) || 200; pic.style.width = W + 'px'; pic.style.height = H + 'px'; const d = Math.min(2, devicePixelRatio || 1); cv.width = (W + PAD * 2) * d; cv.height = (H + PAD * 2) * d; show(); };
    const at = (e) => { const q = pic.getBoundingClientRect(); return [(e.clientX - q.left) / q.width, (e.clientY - q.top) / q.height]; };
    cv.onpointerdown = (e) => {
      e.preventDefault(); cv.setPointerCapture(e.pointerId); const [x, y] = at(e);
      if (mode === 'free') { line = [clamp(x, 0, 1), clamp(y, 0, 1)]; grab = { free: true }; return draw(); }
      const near = 30, side = (v, a, z, u) => Math.abs(v - a) * u < near && Math.abs(v - a) <= Math.abs(v - z) ? -1 : Math.abs(v - z) * u < near ? 1 : 0;
      let i = side(x, b.x, b.x + b.w, W), j = side(y, b.y, b.y + b.h, H); const inX = x > b.x - near / W && x < b.x + b.w + near / W, inY = y > b.y - near / H && y < b.y + b.h + near / H;
      if (!inX || !inY) return; if (mode !== 'rect' && !(i && j)) i = j = 0; grab = { i, j, x, y, b: { ...b } };
    };
    cv.onpointermove = (e) => {
      if (!grab) return; const [x, y] = at(e), g = grab, o = g.b;
      if (g.free) { const u = clamp(x, 0, 1), v = clamp(y, 0, 1), l = line.length; if (Math.hypot((u - line[l - 2]) * W, (v - line[l - 1]) * H) > 3) { line.push(u, v); draw(); } return; }
      if (!g.i && !g.j) b = { ...o, x: clamp(o.x + x - g.x, 0, 1 - o.w), y: clamp(o.y + y - g.y, 0, 1 - o.h) };
      else {
        const mw = Math.min(1, 24 / W), mh = Math.min(1, 24 / H); let l = o.x, t = o.y, r = o.x + o.w, d = o.y + o.h;
        if (g.i < 0) l = clamp(l + x - g.x, 0, r - mw); if (g.i > 0) r = clamp(r + x - g.x, l + mw, 1); if (g.j < 0) t = clamp(t + y - g.y, 0, d - mh); if (g.j > 0) d = clamp(d + y - g.y, t + mh, 1);
        if (mode !== 'rect') { const s = Math.min(Math.max((r - l) * W, (d - t) * H), (g.i < 0 ? o.x + o.w : 1 - o.x) * W, (g.j < 0 ? o.y + o.h : 1 - o.y) * H); if (g.i < 0) l = r - s / W; else r = l + s / W; if (g.j < 0) t = d - s / H; else d = t + s / H; }
        b = { x: l, y: t, w: r - l, h: d - t };
      }
      draw();
    };
    cv.onpointerup = cv.onpointercancel = () => { if (grab && grab.free && line.length < 16) line = null; grab = null; draw(); };
    const finish = () => {
      if (mode === 'free') {
        if (!line) return { none: true };
        const X = line.filter((_, i) => !(i % 2)), Y = line.filter((_, i) => i % 2), x = Math.min(...X), y = Math.min(...Y), w = Math.max(0.01, Math.max(...X) - x), h = Math.max(0.01, Math.max(...Y) - y), step = Math.max(1, Math.ceil(X.length / 220)), p = [];
        for (let i = 0; i < X.length; i += step) p.push(r4((X[i] - x) / w), r4((Y[i] - y) / h));
        return { x: r4(x), y: r4(y), w: r4(w), h: r4(h), s: 'free', p };
      }
      const c = { x: r4(b.x), y: r4(b.y), w: r4(b.w), h: r4(b.h), s: mode === 'circle' ? 'circle' : 'rect' }; return c.s === 'rect' && c.w > 0.999 && c.h > 0.999 ? { all: true } : c;
    };
    dialog.onclick = (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.mode) { mode = t.dataset.mode; if (mode === 'square' || mode === 'circle') even(); if (mode === 'free') line = null; show(); }
      if (t.dataset.do === 'no') dialog.close();
      if (t.dataset.do === 'all') { result = { all: true }; dialog.close(); }
      if (t.dataset.do === 'yes') { const r = finish(); if (r.none) { tip.textContent = 'Draw a loop around the part you want first'; return; } result = r; dialog.close(); }
    };
    const resize = () => fit(); addEventListener('resize', resize);
    dialog.addEventListener('close', () => { removeEventListener('resize', resize); dialog.innerHTML = ''; ok(result); }, { once: true });
    img.onload = fit; img.onerror = () => dialog.close(); dialog.showModal(); img.src = src;
  });
}
// the same cut for the page (CSS) and for PDFs (canvas)
export const clipCss = (c) => !c || c.s === 'rect' ? 'none' : c.s === 'circle' ? 'ellipse(50% 50%)' : 'polygon(' + Array.from({ length: c.p.length / 2 }, (_, i) => c.p[i * 2] * 100 + '% ' + c.p[i * 2 + 1] * 100 + '%').join(',') + ')';
export function clipCanvas(ctx, c, w, h) {
  if (!c || c.s === 'rect') return; ctx.beginPath();
  if (c.s === 'circle') ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, 7); else for (let i = 0; i < c.p.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](c.p[i] * w, c.p[i + 1] * h);
  ctx.clip();
}
