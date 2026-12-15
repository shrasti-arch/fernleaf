// Finds the object at a point of a picture. Runs beside the app, so the page never freezes, and sends nothing anywhere.
import * as ort from '../cutout/ort.js';
const N = 320, MEAN = [0.485, 0.456, 0.406], DEV = [0.229, 0.224, 0.225];
ort.env.wasm.numThreads = 1;
let model, pic, W, H, gray, whole;
const ready = () => model; // set up by the first message, which brings the engine and the model
const small = new OffscreenCanvas(N, N), sc = small.getContext('2d', { willReadFrequently: true });

async function look(b) { // how much each spot of a part of the picture belongs to its main object
  const s = await ready(); sc.imageSmoothingQuality = 'high'; sc.drawImage(pic, b.x, b.y, b.w, b.h, 0, 0, N, N);
  const d = sc.getImageData(0, 0, N, N).data, x = new Float32Array(3 * N * N); let top = 1; for (let i = 0; i < d.length; i++) if (i % 4 < 3 && d[i] > top) top = d[i];
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) x[c * N * N + i] = (d[i * 4 + c] / top - MEAN[c]) / DEV[c];
  const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }, [s.outputNames[0]]); return { b, m: r[s.outputNames[0]].data };
}
function part({ b, m }, px, py) { // the joined-up piece under the point
  const cx = Math.round((px - b.x) / b.w * N), cy = Math.round((py - b.y) / b.h * N); let at = -1, near = 99;
  for (let y = Math.max(0, cy - 7); y <= Math.min(N - 1, cy + 7); y++) for (let x = Math.max(0, cx - 7); x <= Math.min(N - 1, cx + 7); x++) { const q = Math.hypot(x - cx, y - cy); if (m[y * N + x] > 0.5 && q < near) { near = q; at = y * N + x; } }
  if (at < 0) return null;
  const on = new Uint8Array(N * N), todo = [at]; on[at] = 1; let n = 0, l = N, t = N, r = 0, d = 0, cut = 0;
  while (todo.length) {
    const i = todo.pop(), x = i % N, y = (i - x) / N; n++; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); d = Math.max(d, y);
    if ((x === 0 && b.x > 1) || (y === 0 && b.y > 1) || (x === N - 1 && b.x + b.w < W - 1) || (y === N - 1 && b.y + b.h < H - 1)) cut++;
    if (x && !on[i - 1] && m[i - 1] > 0.5) { on[i - 1] = 1; todo.push(i - 1); } if (x < N - 1 && !on[i + 1] && m[i + 1] > 0.5) { on[i + 1] = 1; todo.push(i + 1); }
    if (y && !on[i - N] && m[i - N] > 0.5) { on[i - N] = 1; todo.push(i - N); } if (y < N - 1 && !on[i + N] && m[i + N] > 0.5) { on[i + N] = 1; todo.push(i + N); }
  }
  return { b, m, on, n, cut, box: { x: b.x + l / N * b.w, y: b.y + t / N * b.h, w: (r - l + 1) / N * b.w, h: (d - t + 1) / N * b.h } };
}
const around = (cx, cy, w, h) => { w = Math.min(W, w); h = Math.min(H, h); return { w, h, x: Math.max(0, Math.min(W - w, cx - w / 2)), y: Math.max(0, Math.min(H - h, cy - h / 2)) }; };
function spread(p) { // the piece at the size of the picture, with its soft edge
  const keep = new Uint8Array(N * N), R = 4; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (p.on[y * N + x]) for (let j = Math.max(0, y - R); j <= Math.min(N - 1, y + R); j += 2) for (let i = Math.max(0, x - R); i <= Math.min(N - 1, x + R); i++) keep[j * N + i] = 1;
  for (let y = 1; y < N - 1; y++) for (let x = 0; x < N; x++) if (!keep[y * N + x] && keep[(y - 1) * N + x] && keep[(y + 1) * N + x]) keep[y * N + x] = 1;
  const out = new Float32Array(W * H), { b, m } = p, v = (x, y) => keep[y * N + x] ? m[y * N + x] : 0;
  for (let y = Math.max(0, Math.floor(b.y)); y < Math.min(H, b.y + b.h); y++) for (let x = Math.max(0, Math.floor(b.x)); x < Math.min(W, b.x + b.w); x++) {
    const u = Math.max(0, Math.min(N - 1.001, (x + 0.5 - b.x) / b.w * N - 0.5)), w = Math.max(0, Math.min(N - 1.001, (y + 0.5 - b.y) / b.h * N - 0.5)), i = u | 0, j = w | 0, f = u - i, g = w - j;
    out[y * W + x] = (v(i, j) * (1 - f) + v(i + 1, j) * f) * (1 - g) + (v(i, j + 1) * (1 - f) + v(i + 1, j + 1) * f) * g;
  }
  return out;
}
function blur(a, r) { // a box average, in time that does not grow with its size
  const t = new Float32Array(W * H), o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) { let s = 0, n = 0; const k = y * W; for (let x = 0; x < Math.min(W, r); x++) { s += a[k + x]; n++; } for (let x = 0; x < W; x++) { if (x + r < W) { s += a[k + x + r]; n++; } if (x - r - 1 >= 0) { s -= a[k + x - r - 1]; n--; } t[k + x] = s / n; } }
  for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let y = 0; y < Math.min(H, r); y++) { s += t[y * W + x]; n++; } for (let y = 0; y < H; y++) { if (y + r < H) { s += t[(y + r) * W + x]; n++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * W + x]; n--; } o[y * W + x] = s / n; } }
  return o;
}
function snug(p) { // pulls the soft edge onto the real edge in the picture (guided filter)
  const r = Math.max(3, Math.round(Math.max(W, H) / 150)), I = gray, map = (f) => { const o = new Float32Array(W * H); for (let i = 0; i < o.length; i++) o[i] = f(i); return o; };
  const mi = blur(I, r), mp = blur(p, r), ip = blur(map((i) => I[i] * p[i]), r), ii = blur(map((i) => I[i] * I[i]), r);
  const a = map((i) => (ip[i] - mi[i] * mp[i]) / (ii[i] - mi[i] * mi[i] + 1e-4)), b = map((i) => mp[i] - a[i] * mi[i]), A = blur(a, r), B = blur(b, r), out = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, ((A[i] * I[i] + B[i]) * 1.6 - 0.3) * 255));
  return out;
}
async function closer(best, x, y) { // a second look at just this object gives a finer edge
  const q = best.box, m = Math.max(q.w, q.h) * 0.14, b = around(q.x + q.w / 2, q.y + q.h / 2, q.w + m * 2, q.h + m * 2); if (b.w * b.h > best.b.w * best.b.h * 0.8) return best;
  const p = part(await look(b), x, y); if (!p) return best;
  const c = p.box, iw = Math.max(0, Math.min(c.x + c.w, q.x + q.w) - Math.max(c.x, q.x)), ih = Math.max(0, Math.min(c.y + c.h, q.y + q.h) - Math.max(c.y, q.y)), same = iw * ih / (c.w * c.h + q.w * q.h - iw * ih), area = p.n * b.w * b.h / (best.n * best.b.w * best.b.h);
  return same > 0.8 && area > 0.75 && area < 1.3 ? p : best;
}
const size = (p) => p.n * p.b.w * p.b.h;

// ---- drawings: the flat colours that things are standing on
let rgb, flats;
function plains() { // every large area of one even colour
  const soft = [0, 1, 2].map((c) => { const f = new Float32Array(W * H); for (let i = 0; i < f.length; i++) f[i] = rgb[i * 4 + c]; return blur(f, 1); }), [R, G, B] = soft;
  const mark = new Uint8Array(W * H), out = [], step = Math.max(6, Math.round(Math.max(W, H) / 60)), todo = new Int32Array(W * H * 2);
  for (let sy = step >> 1; sy < H; sy += step) for (let sx = step >> 1; sx < W; sx += step) {
    const s = sy * W + sx; if (mark[s]) continue; const on = new Uint8Array(W * H); let top = 0, n = 0, r = R[s], g = G[s], b = B[s], rim = 0; todo[top++] = s; on[s] = 1;
    while (top) {
      const i = todo[--top], x = i % W; n++; mark[i] = 1; r += (R[i] - r) / Math.min(n, 4000); g += (G[i] - g) / Math.min(n, 4000); b += (B[i] - b) / Math.min(n, 4000); if (!x || x === W - 1 || i < W || i >= W * (H - 1)) rim++;
      for (const k of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) { if (k < 0 || k >= W * H || on[k]) continue; if (Math.abs(R[k] - r) + Math.abs(G[k] - g) + Math.abs(B[k] - b) < 40 && Math.abs(R[k] - R[i]) + Math.abs(G[k] - G[i]) + Math.abs(B[k] - B[i]) < 16) { on[k] = 1; todo[top++] = k; } }
    }
    if (n > W * H * 0.012) out.push({ on, n, rim, c: [r, g, b] });
  }
  const join = []; for (const p of out) { // corners of the same colour around a round picture count as one
    if (!p.rim) continue; const q = join.find((o) => Math.abs(o.c[0] - p.c[0]) + Math.abs(o.c[1] - p.c[1]) + Math.abs(o.c[2] - p.c[2]) < 45); if (!q) join.push({ ...p, many: 1 }); else { q.many++; const on = q.on.slice(); for (let i = 0; i < on.length; i++) if (p.on[i]) on[i] = 1; q.on = on; q.n += p.n; q.rim += p.rim; }
  }
  return out.filter((p) => p.n > W * H * 0.04).concat(join.filter((p) => p.many > 1));
}
function standing(x, y) { // what stands on those colours, under the point
  const s = Math.min(H - 1, Math.max(0, y | 0)) * W + Math.min(W - 1, Math.max(0, x | 0)), list = [], todo = new Int32Array(W * H);
  for (const p of flats) {
    if (p.on[s]) { // the colour itself was touched: a round badge, say, with everything in it
      if (p.rim > (W + H) * 2 * 0.2) continue; const out = new Uint8Array(W * H); let top = 0, n = 0; const put = (i) => { if (!out[i] && !p.on[i]) { out[i] = 1; todo[top++] = i; } };
      for (let x = 0; x < W; x++) { put(x); put(W * (H - 1) + x); } for (let y = 0; y < H; y++) { put(y * W); put(y * W + W - 1); }
      while (top) { const i = todo[--top], x = i % W; n++; if (x) put(i - 1); if (x < W - 1) put(i + 1); if (i >= W) put(i - W); if (i < W * (H - 1)) put(i + W); }
      const m = W * H - n; // only when something is standing on it; a patch of fur or a stripe is not an object
      if (n > W * H * 0.04 && m - p.n > m * 0.12 && !list.some((q) => q.n / m > 0.88 && q.n / m < 1.14)) list.push({ on: out.map((v) => 1 - v), n: m }); continue;
    }
    const on = new Uint8Array(W * H); let top = 0, n = 0, rim = 0; todo[top++] = s; on[s] = 1;
    while (top) { const i = todo[--top], x = i % W; n++; if (!x || x === W - 1 || i < W || i >= W * (H - 1)) rim++; for (const k of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (k >= 0 && k < W * H && !on[k] && !p.on[k]) { on[k] = 1; todo[top++] = k; } }
    if (n < W * H * 0.0015 || n > W * H * 0.9 || rim > (W + H) * 2 * 0.2) continue;
    if (!list.some((q) => q.n / n > 0.88 && q.n / n < 1.14)) list.push({ on, n });
  }
  return list.sort((a, b) => a.n - b.n);
}
function crisp(p) { // a drawn edge is already exact: trim the one blended pixel and soften
  const f = new Float32Array(W * H), { on } = p; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; f[i] = on[i] && on[i - 1] && on[i + 1] && on[i - W] && on[i + W] ? 1 : 0; }
  const a = blur(f, 1), out = new Uint8Array(W * H); for (let i = 0; i < out.length; i++) out[i] = Math.min(255, a[i] * 290); return out;
}
async function find(x, y, tell) { // the sensible objects under the point, small to big, and the likeliest of them
  flats = flats || plains(); const drawn = standing(x, y), all = part(whole, x, y);
  if (drawn.some((p) => p.n > W * H * 0.02)) { const least = drawn[drawn.length - 1].n * 0.06, k = drawn.findIndex((p) => p.n >= least); return { a: drawn.map(crisp), pick: k }; }
  const big = Math.max(W, H), list = []; let spare = null;
  if (all && all.n < N * N * 0.93) { list.push(all); tell(snug(spread(all))); }
  for (const z of [0.3, 0.19]) {
    const p = part(await look(around(x, y, big * z, big * z)), x, y); if (!p || p.n > N * N * 0.8 || p.n < 300) continue;
    if (p.cut > 10) { spare = spare || p; continue; }
    if (!list.some((q) => { const k = size(p) / size(q); return k > 0.8 && k < 1.25; })) list.push(p);
  }
  if (!list.length && spare) list.push(spare); if (!list.length) return null;
  list.sort((a, b) => size(a) - size(b)); const least = Math.max(W * H * N * N * 0.004, size(list[list.length - 1]) * 0.05), k = list.findIndex((p) => size(p) >= least), pick = k < 0 ? list.length - 1 : k;
  if (list[pick] !== all) list[pick] = await closer(list[pick], x, y);
  return { a: list.map((p) => snug(spread(p))), pick };
}
async function loop(p) { // the object inside a line drawn around it
  const X = p.filter((_, i) => !(i % 2)).map((v) => v * W), Y = p.filter((_, i) => i % 2).map((v) => v * H), l = Math.min(...X), t = Math.min(...Y), w = Math.max(...X) - l, h = Math.max(...Y) - t;
  const c = new OffscreenCanvas(W, H).getContext('2d'); c.beginPath(); X.forEach((v, i) => c[i ? 'lineTo' : 'moveTo'](v, Y[i])); c.closePath(); c.fill(); const d = c.getImageData(0, 0, W, H).data, inside = new Uint8Array(W * H); let room = 0; for (let i = 0; i < inside.length; i++) if (d[i * 4 + 3] > 127) { inside[i] = 1; room++; }
  flats = flats || plains(); const a = [];
  for (const f of flats) { let hit = 0; for (let i = 0; i < inside.length; i++) if (inside[i] && f.on[i]) hit++; if (hit < room * 0.12 || hit > room * 0.9) continue; const line = X.filter((v, i) => f.on[Math.min(H - 1, Y[i] | 0) * W + Math.min(W - 1, v | 0)]).length; if (line < X.length * 0.8) continue; const on = new Uint8Array(W * H); for (let i = 0; i < on.length; i++) on[i] = inside[i] && !f.on[i] ? 1 : 0; a.push(crisp({ on })); break; }
  for (const k of [1.12, 1.7, 0]) { if (a.length) break; const r = k ? await look(around(l + w / 2, t + h / 2, w * k, h * k)) : whole, on = new Uint8Array(N * N); let n = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = Math.min(W - 1, r.b.x + (i + 0.5) / N * r.b.w | 0), y = Math.min(H - 1, r.b.y + (j + 0.5) / N * r.b.h | 0); if (r.m[j * N + i] > 0.4 && inside[y * W + x]) { on[j * N + i] = 1; n++; } }
    if (n * r.b.w * r.b.h / N / N > room * 0.2) { const m = snug(spread({ ...r, on })); for (let i = 0; i < m.length; i++) if (!inside[i]) m[i] = 0; a.push(m); } }
  a.push(crisp({ on: inside })); return { a, pick: 0 }; // "bigger" is the whole loop, just as it was drawn
}
let line = Promise.resolve();
onmessage = ({ data: q }) => { line = line.then(async () => {
  try {
    if (q.engine) { const url = URL.createObjectURL(new Blob([q.engine], { type: 'application/wasm' })); ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': url, 'ort-wasm-simd-threaded.wasm': url }; model = await ort.InferenceSession.create(new Uint8Array(q.model), { executionProviders: ['wasm'] }); return postMessage({ id: q.id }); }
    if (q.open) {
      pic = q.open; W = pic.width; H = pic.height; const c = new OffscreenCanvas(W, H).getContext('2d'); c.drawImage(pic, 0, 0); const d = c.getImageData(0, 0, W, H).data; rgb = d; flats = null; gray = new Float32Array(W * H); for (let i = 0; i < gray.length; i++) gray[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
      whole = await look({ x: 0, y: 0, w: W, h: H }); postMessage({ id: q.id });
    } else { const r = q.line ? await loop(q.line) : await find(q.x * W, q.y * H, (a) => postMessage({ id: q.id, early: a }, [a.buffer])); postMessage({ id: q.id, ...r }, r ? r.a.map((m) => m.buffer) : []); }
  } catch (e) { postMessage({ id: q.id, error: String(e && e.message || e) }); }
}); };
