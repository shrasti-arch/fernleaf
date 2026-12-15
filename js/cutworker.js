// Finds the object at a point of a picture. Runs beside the app, so the page never freezes, and sends nothing anywhere.
import * as ort from '../cutout/ort.wasm.min.mjs';
const N = 320, MEAN = [0.485, 0.456, 0.406], DEV = [0.229, 0.224, 0.225];
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = new URL('../cutout/', import.meta.url).href;
let model, pic, W, H, gray, whole;
const ready = () => model || (model = ort.InferenceSession.create(new URL('../cutout/u2netp.onnx', import.meta.url).href, { executionProviders: ['wasm'] }).catch((e) => { model = null; throw e; }));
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
async function find(x, y) {
  let best = part(whole, x, y), spare = null; const big = Math.max(W, H);
  if (best && best.n > N * N * 0.93) best = null;
  for (const z of [0.6, 0.4, 0.25]) { if (best) break; const p = part(await look(around(x, y, big * z, big * z)), x, y); if (!p || p.n > N * N * 0.9) continue; if (p.cut < 12) best = p; else spare = spare || p; }
  best = best || spare; if (!best) return null;
  const q = best.box, m = Math.max(q.w, q.h) * 0.14, b = around(q.x + q.w / 2, q.y + q.h / 2, q.w + m * 2, q.h + m * 2); // a closer look gives a finer edge
  if (b.w * b.h < best.b.w * best.b.h * 0.8) { const p = part(await look(b), x, y); if (p) { const c = p.box, iw = Math.min(c.x + c.w, q.x + q.w) - Math.max(c.x, q.x), ih = Math.min(c.y + c.h, q.y + q.h) - Math.max(c.y, q.y), same = Math.max(0, iw) * Math.max(0, ih) / (c.w * c.h + q.w * q.h - Math.max(0, iw) * Math.max(0, ih)); const area = p.n * b.w * b.h / (best.n * best.b.w * best.b.h); if (same > 0.8 && area > 0.75 && area < 1.3) best = p; } }
  return snug(spread(best));
}
let line = Promise.resolve();
onmessage = ({ data: q }) => { line = line.then(async () => {
  try {
    if (q.open) {
      pic = q.open; W = pic.width; H = pic.height; const c = new OffscreenCanvas(W, H).getContext('2d'); c.drawImage(pic, 0, 0); const d = c.getImageData(0, 0, W, H).data; gray = new Float32Array(W * H); for (let i = 0; i < gray.length; i++) gray[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
      whole = await look({ x: 0, y: 0, w: W, h: H }); postMessage({ id: q.id });
    } else { const a = await find(q.x * W, q.y * H); postMessage({ id: q.id, a }, a ? [a.buffer] : []); }
  } catch (e) { postMessage({ id: q.id, error: String(e && e.message || e) }); }
}); };
