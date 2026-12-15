import { getStroke } from '../vendor/perfect-freehand.js';
import { pageBox } from './data.js';
import { path as shapePath, dash, isLine } from './shapes.js';
import { clipCanvas } from './crop.js';

// A stroke is { t: tool, c: colour, k: thickness, s: 1 if drawn with a real stylus, p: [x, y, pressure, ...] }
const shapes = new WeakMap(), grains = new Map();
const FLAT = { marker: [8, 0.92], highlighter: [22, 0.38] };
const FREE = {
  round: { size: 5.6, thinning: 0.14, smoothing: 0.72, streamline: 0.46 }, // bullet tip: even, solid and slightly inky at the ends
  pen: { size: 4.6, thinning: 0.62, smoothing: 0.6, streamline: 0.42 },
  brush: { size: 18, thinning: 0.78, smoothing: 0.7, streamline: 0.5, start: { taper: 14 }, end: { taper: 34 } },
  pencil: { size: 2.9, thinning: 0.35, smoothing: 0.4, streamline: 0.34 },
};
const points = (s) => { const a = []; for (let i = 0; i < s.p.length; i += 3) a.push([s.p[i], s.p[i + 1], s.p[i + 2]]); return a; };

export function bounds(s) {
  const g = shapes.get(s);
  if (g) return g.box;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < s.p.length; i += 3) { a = Math.min(a, s.p[i]); b = Math.min(b, s.p[i + 1]); c = Math.max(c, s.p[i]); d = Math.max(d, s.p[i + 1]); }
  const r = (FLAT[s.t] ? FLAT[s.t][0] : (FREE[s.t] || FREE.pen).size) * s.k / 2 + 2;
  return { x: a - r, y: b - r, w: c - a + 2 * r, h: d - b + 2 * r };
}
function shape(s, live) {
  if (!live && shapes.has(s)) return shapes.get(s);
  const path = new Path2D(), pts = points(s), box = bounds(s);
  if (FLAT[s.t]) {
    path.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 1) path.lineTo(pts[0][0] + 0.01, pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) path.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
    if (pts.length > 1) path.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  } else {
    const o = FREE[s.t] || FREE.pen, out = getStroke(pts, { ...o, size: o.size * s.k, simulatePressure: !s.s, last: !live });
    if (out.length) {
      const n = out.length;
      path.moveTo((out[n - 1][0] + out[0][0]) / 2, (out[n - 1][1] + out[0][1]) / 2);
      for (let i = 0; i < n; i++) { const p = out[i], q = out[(i + 1) % n]; path.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
      path.closePath();
    }
  }
  const g = { path, box };
  if (!live) shapes.set(s, g);
  return g;
}
function grain(ctx, color) {
  if (!grains.has(color)) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), n = parseInt(color.slice(1), 16), d = x.createImageData(128, 128);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = n >> 16; d.data[i + 1] = (n >> 8) & 255; d.data[i + 2] = n & 255; d.data[i + 3] = 120 + rnd() * 135; }
    x.putImageData(d, 0, 0); grains.set(color, c);
  }
  const p = ctx.createPattern(grains.get(color), 'repeat');
  if (p.setTransform) p.setTransform(new DOMMatrix().scale(0.6));
  return p;
}
export function drawStroke(ctx, s, live) {
  const g = shape(s, live), f = FLAT[s.t];
  ctx.save();
  if (f) {
    ctx.globalAlpha = f[1]; ctx.strokeStyle = s.c; ctx.lineWidth = f[0] * s.k; ctx.lineJoin = 'round';
    ctx.lineCap = s.t === 'highlighter' && s.p.length > 3 ? 'butt' : 'round';
    ctx.stroke(g.path);
  } else { ctx.fillStyle = s.t === 'pencil' ? grain(ctx, s.c) : s.c; ctx.fill(g.path);
    if (s.t === 'round') { // ink gathers where a marker rests on the paper
      const n = s.p.length, r = FREE.round.size * s.k * 0.46; ctx.globalAlpha = 0.16; ctx.globalCompositeOperation = 'multiply';
      for (const i of live || n < 4 ? [0] : [0, n - 3]) { ctx.beginPath(); ctx.arc(s.p[i], s.p[i + 1], r, 0, 7); ctx.fill(); }
    }
  }
  ctx.restore();
}

const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
export function wrap(ctx, text, width) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/(?<= )/)) {
      if (line && ctx.measureText((line + word).trimEnd()).width > width) { lines.push(line); line = ''; }
      let w = word;
      while (ctx.measureText(w.trimEnd()).width > width && w.length > 1) { let n = w.length; while (n > 1 && ctx.measureText(w.slice(0, n)).width > width) n--; lines.push(w.slice(0, n)); w = w.slice(n); }
      line += w;
    }
    lines.push(line);
  }
  return lines;
}
export async function drawItems(ctx, items, srcOf) {
  for (const i of items) {
    ctx.save();
    ctx.translate(i.x + i.w / 2, i.y + i.h / 2); ctx.rotate(i.r * Math.PI / 180); ctx.translate(-i.w / 2, -i.h / 2);
    if (i.type === 'text') {
      const f = '"' + i.font + '"';
      await document.fonts.load(i.size + 'px ' + f, i.text || 'a');
      ctx.font = i.size + 'px ' + f + ', Kalam, sans-serif'; ctx.fillStyle = i.color; ctx.textBaseline = 'alphabetic';
      const lh = i.size * 1.3, m = ctx.measureText('Hg'), up = m.fontBoundingBoxAscent || i.size * 0.9, dn = m.fontBoundingBoxDescent || i.size * 0.3;
      wrap(ctx, i.text, i.w).forEach((t, n) => ctx.fillText(t, 0, n * lh + (lh - up - dn) / 2 + up));
    } else if (i.type === 'shape') {
      const p = new Path2D(shapePath(i.shape, i.w, i.h, i.sw)); ctx.fillStyle = ctx.strokeStyle = i.color; ctx.lineWidth = i.sw; ctx.lineCap = ctx.lineJoin = 'round'; ctx.setLineDash(dash(i.shape, i.sw));
      if (!isLine(i.shape) && i.fill !== 'none') { ctx.globalAlpha = i.fill === 'soft' ? 0.24 : 1; ctx.fill(p); ctx.globalAlpha = 1; }
      ctx.stroke(p);
    } else {
      const im = await load(await srcOf(i)), c = i.crop;
      if (im) { clipCanvas(ctx, c, i.w, i.h); if (c) { const W = im.naturalWidth, H = im.naturalHeight; ctx.drawImage(im, c.x * W, c.y * H, c.w * W, c.h * H, 0, 0, i.w, i.h); } else ctx.drawImage(im, 0, 0, i.w, i.h); }
    }
    ctx.restore();
  }
}
export function drawPaper(ctx, kind, x, y, w, h, color) {
  ctx.fillStyle = color; ctx.fillRect(x, y, w, h);
  const lines = (step, vertical) => { for (let v = step; v < (vertical ? w : h); v += step) vertical ? ctx.fillRect(x + v, y, 1, h) : ctx.fillRect(x, y + v - 1, w, 1); };
  if (kind === 'Ruled') { ctx.fillStyle = '#B4C5C8'; lines(32); }
  if (kind === 'Grid') { ctx.fillStyle = '#CBD6CF'; lines(24); lines(24, true); }
  if (kind === 'Dotted') { ctx.fillStyle = '#A9B9A6'; for (let a = 12; a < w; a += 24) for (let b = 12; b < h; b += 24) { ctx.beginPath(); ctx.arc(x + a, y + b, 1.2, 0, 7); ctx.fill(); } }
}
export function contentBox(page) {
  const box = pageBox(page);
  if (box) return { x: page.ox || 0, y: page.oy || 0, ...box };
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const add = (q) => { a = Math.min(a, q.x); b = Math.min(b, q.y); c = Math.max(c, q.x + q.w); d = Math.max(d, q.y + q.h); };
  page.strokes.forEach((s) => add(bounds(s))); page.items.forEach(add);
  return c < a ? null : { x: a, y: b, w: c - a, h: d - b };
}
