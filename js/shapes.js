// Each shape is one path that fills its own box, so the page and the PDF draw exactly the same thing.
export const SHAPES = [['rect', 'Square'], ['round', 'Rounded square'], ['ellipse', 'Circle'], ['triangle', 'Triangle'], ['right', 'Right triangle'], ['diamond', 'Diamond'], ['pentagon', 'Pentagon'], ['hexagon', 'Hexagon'], ['star', 'Star'], ['heart', 'Heart'], ['bubble', 'Speech bubble'], ['cloud', 'Cloud'], ['line', 'Line'], ['dash', 'Dotted line'], ['arrow', 'Arrow'], ['double', 'Two-way arrow']];
export const isLine = (k) => ['line', 'dash', 'arrow', 'double'].includes(k);
const n = (v) => Math.round(v * 10) / 10;
// points on a circle, stretched to fill the box
function ring(list) { const x = list.map((p) => p[0]), y = list.map((p) => p[1]), a = Math.min(...x), b = Math.min(...y), w = Math.max(...x) - a, h = Math.max(...y) - b; return list.map((p) => [(p[0] - a) / w, (p[1] - b) / h]); }
const round = (c, r) => ring(Array.from({ length: c * (r ? 2 : 1) }, (_, i) => { const t = -Math.PI / 2 + i * Math.PI * 2 / (c * (r ? 2 : 1)), q = r && i % 2 ? r : 1; return [Math.cos(t) * q, Math.sin(t) * q]; }));
const POLY = { triangle: [[0.5, 0], [1, 1], [0, 1]], right: [[0, 0], [1, 1], [0, 1]], diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], pentagon: round(5), hexagon: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]], star: round(5, 0.42) };
export function path(k, W, H, s) {
  const i = s / 2, w = Math.max(1, W - s), h = Math.max(1, H - s), X = (v) => n(i + v * w), Y = (v) => n(i + v * h);
  if (isLine(k)) {
    const y = n(H / 2), a = Math.max(9, s * 3), l = n(W - i), g = k === 'arrow' || k === 'double';
    return `M${n(i)} ${y}L${l} ${y}` + (g ? `M${n(l - a)} ${n(y - a * 0.75)}L${l} ${y}L${n(l - a)} ${n(y + a * 0.75)}` : '') + (k === 'double' ? `M${n(i + a)} ${n(y - a * 0.75)}L${n(i)} ${y}L${n(i + a)} ${n(y + a * 0.75)}` : '');
  }
  if (POLY[k]) return 'M' + POLY[k].map((p) => X(p[0]) + ' ' + Y(p[1])).join('L') + 'Z';
  if (k === 'ellipse') return `M${X(0)} ${Y(0.5)}A${n(w / 2)} ${n(h / 2)} 0 1 1 ${X(1)} ${Y(0.5)}A${n(w / 2)} ${n(h / 2)} 0 1 1 ${X(0)} ${Y(0.5)}Z`;
  if (k === 'round') { const r = n(Math.min(w, h) * 0.18), x0 = X(0), x1 = X(1), y0 = Y(0), y1 = Y(1); return `M${x0 + r} ${y0}H${n(x1 - r)}A${r} ${r} 0 0 1 ${x1} ${n(y0 + r)}V${n(y1 - r)}A${r} ${r} 0 0 1 ${n(x1 - r)} ${y1}H${n(x0 + r)}A${r} ${r} 0 0 1 ${x0} ${n(y1 - r)}V${n(y0 + r)}A${r} ${r} 0 0 1 ${n(x0 + r)} ${y0}Z`; }
  if (k === 'heart') return `M${X(0.5)} ${Y(1)}C${X(0.2)} ${Y(0.78)} ${X(0)} ${Y(0.56)} ${X(0)} ${Y(0.3)}C${X(0)} ${Y(0.1)} ${X(0.13)} ${Y(0)} ${X(0.27)} ${Y(0)}C${X(0.38)} ${Y(0)} ${X(0.47)} ${Y(0.08)} ${X(0.5)} ${Y(0.2)}C${X(0.53)} ${Y(0.08)} ${X(0.62)} ${Y(0)} ${X(0.73)} ${Y(0)}C${X(0.87)} ${Y(0)} ${X(1)} ${Y(0.1)} ${X(1)} ${Y(0.3)}C${X(1)} ${Y(0.56)} ${X(0.8)} ${Y(0.78)} ${X(0.5)} ${Y(1)}Z`;
  if (k === 'bubble') return `M${X(0.12)} ${Y(0)}H${X(0.88)}Q${X(1)} ${Y(0)} ${X(1)} ${Y(0.14)}V${Y(0.64)}Q${X(1)} ${Y(0.78)} ${X(0.88)} ${Y(0.78)}H${X(0.42)}L${X(0.2)} ${Y(1)}L${X(0.24)} ${Y(0.78)}H${X(0.12)}Q${X(0)} ${Y(0.78)} ${X(0)} ${Y(0.64)}V${Y(0.14)}Q${X(0)} ${Y(0)} ${X(0.12)} ${Y(0)}Z`;
  if (k === 'cloud') return `M${X(0.24)} ${Y(1)}C${X(0.08)} ${Y(1)} ${X(0)} ${Y(0.86)} ${X(0)} ${Y(0.72)}C${X(0)} ${Y(0.55)} ${X(0.09)} ${Y(0.44)} ${X(0.2)} ${Y(0.43)}C${X(0.2)} ${Y(0.16)} ${X(0.34)} ${Y(0)} ${X(0.5)} ${Y(0)}C${X(0.64)} ${Y(0)} ${X(0.74)} ${Y(0.12)} ${X(0.78)} ${Y(0.32)}C${X(0.92)} ${Y(0.33)} ${X(1)} ${Y(0.48)} ${X(1)} ${Y(0.66)}C${X(1)} ${Y(0.86)} ${X(0.91)} ${Y(1)} ${X(0.78)} ${Y(1)}Z`;
  return `M${X(0)} ${Y(0)}H${X(1)}V${Y(1)}H${X(0)}Z`;
}
export const SOFT = 0.3; // how strong a see-through filling is
export const dash = (k, s) => k === 'dash' ? [0.1, s * 2.6] : [];
