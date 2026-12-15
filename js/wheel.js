// A classic colour wheel: hue around, strength outwards, with a slider for light and dark.
export const toHex = (h, s, v) => { const f = (n) => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }; return ('#' + f(5) + f(3) + f(1)).toUpperCase(); };
export const toHsv = (x) => { const n = parseInt(x.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, v = Math.max(r, g, b), c = v - Math.min(r, g, b); return [c ? ((v === r ? (g - b) / c : v === g ? 2 + (b - r) / c : 4 + (r - g) / c) * 60 + 360) % 360 : 0, v ? c / v : 0, v]; };
const disc = new Map();
function paint(px) {
  if (disc.has(px)) return disc.get(px);
  const c = document.createElement('canvas'); c.width = c.height = px; const x = c.getContext('2d'), d = x.createImageData(px, px), r = px / 2;
  for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
    const a = i + 0.5 - r, b = j + 0.5 - r, q = Math.hypot(a, b) / r; if (q > 1.02) continue;
    const n = parseInt(toHex((Math.atan2(b, a) * 180 / Math.PI + 360) % 360, Math.min(1, q), 1).slice(1), 16), o = (j * px + i) * 4;
    d.data[o] = n >> 16; d.data[o + 1] = (n >> 8) & 255; d.data[o + 2] = n & 255; d.data[o + 3] = 255 * Math.max(0, Math.min(1, (1 - q) * r + 0.5));
  }
  x.putImageData(d, 0, 0); disc.set(px, c); return c;
}
export class Wheel {
  constructor(el, size, on) {
    this.on = on; el.classList.add('cw');
    el.innerHTML = `<div class="disc" style="width:${size}px;height:${size}px"><canvas aria-hidden="true"></canvas><i></i></div><input type="range" min="0" max="100" aria-label="Light or dark">`;
    this.d = el.querySelector('.disc'); this.k = el.querySelector('i'); this.r = el.querySelector('input'); this.c = el.querySelector('canvas');
    const px = Math.round(size * Math.min(2, devicePixelRatio || 1)); this.c.width = this.c.height = px; this.px = px; this.h = 0; this.s = 0; this.v = 1;
    const pick = (e) => { const b = this.d.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1; this.h = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; this.s = Math.min(1, Math.hypot(x, y)); if (!this.mine && this.v < 0.75) this.v = 0.9; this.show(); this.on(toHex(this.h, this.s, this.v), false); };
    this.d.addEventListener('pointerdown', (e) => { e.preventDefault(); this.d.setPointerCapture(e.pointerId); this.held = true; pick(e); });
    this.d.addEventListener('pointermove', (e) => { if (this.held) pick(e); });
    for (const t of ['pointerup', 'pointercancel']) this.d.addEventListener(t, () => { if (this.held) { this.held = false; this.on(toHex(this.h, this.s, this.v), true); } });
    this.r.addEventListener('input', () => { this.v = this.r.value / 100; this.mine = true; this.show(); this.on(toHex(this.h, this.s, this.v), false); });
    this.r.addEventListener('change', () => this.on(toHex(this.h, this.s, this.v), true));
  }
  set(hex) { if (toHex(this.h, this.s, this.v) !== hex.toUpperCase()) { const [h, s, v] = toHsv(hex); if (s && v) this.h = h; if (v) this.s = s; this.v = v; this.mine = false; } this.show(); }
  show() {
    const x = this.c.getContext('2d'), a = this.h * Math.PI / 180; x.clearRect(0, 0, this.px, this.px); x.drawImage(paint(this.px), 0, 0);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(0,0,0,' + (1 - this.v) * 0.45 + ')'; x.fillRect(0, 0, this.px, this.px); x.globalCompositeOperation = 'source-over';
    this.k.style.left = 50 + Math.cos(a) * this.s * 50 + '%'; this.k.style.top = 50 + Math.sin(a) * this.s * 50 + '%'; this.k.style.background = toHex(this.h, this.s, this.v);
    this.r.value = Math.round(this.v * 100); this.r.style.setProperty('--full', toHex(this.h, this.s, 1));
  }
}
