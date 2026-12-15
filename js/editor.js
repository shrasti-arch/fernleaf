import { drawStroke, bounds, contentBox, wrap } from './draw.js';
import { pageBox, THICK, EDGE } from './data.js';
import { blobUrl, uid } from './db.js';
import * as sound from './sound.js';
import { path as shapePath, dash, isLine } from './shapes.js';
import { clipCss } from './crop.js';

const MIN = 0.1, MAX = 6, clampZ = (z) => Math.max(MIN, Math.min(MAX, z));
const round = (n, k = 10) => Math.round(n * k) / k;
export const srcOf = async (i) => i.type === 'sticker' ? 'stickers/' + i.src + '.svg' : blobUrl(i.src);

export class Editor {
  constructor(stage, on) {
    this.stage = stage; this.on = on;
    stage.innerHTML = '<div class="world"><div class="sheet"></div><div class="items"></div></div><canvas class="ink" aria-label="Writing area"></canvas><canvas class="ink" aria-hidden="true"></canvas><p class="hint">Start anywhere</p>';
    this.world = stage.querySelector('.world'); this.sheet = stage.querySelector('.sheet'); this.holder = stage.querySelector('.items');
    [this.base, this.top] = stage.querySelectorAll('canvas'); this.hintEl = stage.querySelector('.hint');
    this.view = { x: 0, y: 0, z: 1 }; this.shown = this.view;
    this.tool = 'pen'; this.color = '#2F4A3A'; this.width = 1; this.font = { font: 'Caveat', size: 32 }; this.ink = []; this.shape = { shape: 'rect', fill: 'none' };
    this.fingers = new Map(); this.penSeen = localStorage.getItem('pen') === '1'; this.els = new Map();
    new ResizeObserver(() => this.measure()).observe(stage);
    stage.addEventListener('pointerdown', (e) => this.down(e));
    stage.addEventListener('pointermove', (e) => this.move(e));
    stage.addEventListener('pointerup', (e) => this.up(e));
    stage.addEventListener('pointercancel', (e) => this.up(e, true));
    stage.addEventListener('contextmenu', (e) => { if (e.target.tagName !== 'TEXTAREA') e.preventDefault(); });
    // iPhone: stops the magnifier and text selection from interrupting a stroke
    stage.addEventListener('touchstart', (e) => { if (e.target.tagName !== 'TEXTAREA' && !e.target.closest('.grip')) e.preventDefault(); }, { passive: false });
    stage.addEventListener('wheel', (e) => {
      e.preventDefault(); const p = this.at(e), v = this.view, u = e.deltaMode ? 24 : 1; this.moved = true;
      if (e.ctrlKey || e.metaKey) this.zoomAt(p.sx, p.sy, v.z * Math.exp(-e.deltaY * u * (Math.abs(e.deltaY) > 40 ? 0.002 : 0.01)));
      else this.setView({ x: v.x - (e.shiftKey ? e.deltaY : e.deltaX) * u, y: v.y - (e.shiftKey ? 0 : e.deltaY) * u, z: v.z });
    }, { passive: false });
  }

  // ---- opening a page
  async load(page) {
    this.page = page; this.past = []; this.future = []; this.live = null; this.drag = null; this.pinch = null; this.sel = null; this.moved = false;
    this.fingers.clear(); this.ink = []; this.flow = null; this.near = null; clearTimeout(this.pause);
    this.holder.textContent = ''; this.els.clear();
    this.sheet.style.backgroundImage = ''; this.bgUrl = page.bg ? await blobUrl(page.bg) : '';
    if (this.page !== page) return;
    this.renderItems(); this.fit();
  }
  async swap(page) { const v = this.view; await this.load(page); this.moved = true; this.setView(v); } // same place, newer contents
  busy() { return !!(this.live || this.drag || this.pinch || this.ink.length || (document.activeElement && document.activeElement.tagName === 'TEXTAREA')); }
  box() { const b = this.page && pageBox(this.page); return b && { x: this.page.ox || 0, y: this.page.oy || 0, ...b }; }
  paper() {
    const p = this.page, b = this.box(), v = this.view, s = this.sheet.style;
    const pat = (z, dot) => ({
      Dotted: ['radial-gradient(circle, #A9B9A6 ' + dot + 'px, transparent ' + dot * 1.35 + 'px)', 24 * z],
      Ruled: ['linear-gradient(transparent ' + (32 * z - Math.max(1, z)) + 'px, #B4C5C8 0)', 32 * z],
      Grid: ['linear-gradient(#CBD6CF ' + Math.max(1, z) + 'px, transparent 0), linear-gradient(90deg, #CBD6CF ' + Math.max(1, z) + 'px, transparent 0)', 24 * z],
      Plain: ['none', 24] })[p.paper] || ['none', 24];
    const st = this.stage.style;
    if (b) {
      st.background = '#D3DDD0';
      const g = this.bgUrl ? ['url("' + this.bgUrl + '")', 0] : pat(1, Math.max(1.2, 0.9 / v.z));
      s.display = 'block'; s.left = b.x + 'px'; s.top = b.y + 'px'; s.width = b.w + 'px'; s.height = b.h + 'px';
      s.backgroundColor = this.bgUrl ? '#fff' : '#FBFAF2'; s.backgroundImage = g[0]; s.backgroundSize = g[1] ? g[1] + 'px ' + g[1] + 'px' : '100% 100%';
    } else {
      const k = v.z < 0.45 ? (v.z < 0.2 ? 8 : 4) : 1, g = pat(v.z * k, Math.max(0.9, 1.2 * v.z));
      s.display = 'none'; st.background = '#FBFAF2'; st.backgroundImage = g[0]; st.backgroundSize = g[1] + 'px ' + g[1] + 'px'; st.backgroundPosition = v.x + 'px ' + v.y + 'px';
    }
    this.hintEl.hidden = !!(p.strokes.length || p.items.length || p.bg || this.live);
  }

  // ---- view
  measure() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (!w || !h) return;
    this.W = w; this.H = h; this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    for (const c of [this.base, this.top]) { c.width = Math.round(w * this.dpr); c.height = Math.round(h * this.dpr); }
    if (!this.page) return;
    if (!this.moved && (this.box() || !this.page.strokes.length)) this.fit(); else this.redraw();
  }
  room() { const W = this.W, side = document.body.dataset.side || 'left', r = W < 700 ? [12, 12, 72, 190] : [this.H < 800 ? 196 : 148, 24, 84, 20]; return { l: side === 'left' ? r[0] : r[1], r: side === 'left' ? r[1] : r[0], t: r[2], b: r[3] }; }
  fit() {
    if (!this.W || !this.page) return;
    this.moved = false;
    const b = this.box(), m = this.room(), aw = this.W - m.l - m.r, ah = this.H - m.t - m.b;
    if (b) {
      const z = this.page.bg && aw > ah ? Math.min(aw / b.w, 1.15) : Math.min(aw / b.w, ah / b.h, 1.6);
      this.setView({ z, x: m.l + (aw - b.w * z) / 2 - b.x * z, y: m.t + Math.max(0, (ah - b.h * z) / 2) - b.y * z });
    } else {
      const c = contentBox(this.page), z = c ? Math.min(1, aw / (c.w + 60), ah / (c.h + 60)) : 1;
      this.setView({ z, x: m.l + aw / 2 - (c ? (c.x + c.w / 2) * z : 0), y: m.t + ah / 2 - (c ? (c.y + c.h / 2) * z : 0) });
    }
  }
  setView(v) {
    this.view = { x: v.x, y: v.y, z: clampZ(v.z) };
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.showView(); });
  }
  zoomAt(sx, sy, z) { const v = this.view, n = clampZ(z); this.setView({ x: sx - (sx - v.x) * n / v.z, y: sy - (sy - v.y) * n / v.z, z: n }); }
  showView() {
    const v = this.view;
    this.world.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.z + ')';
    this.world.style.setProperty('--un', 1 / v.z);
    this.paper(); this.on.zoom(v.z);
    clearTimeout(this.later);
    if ((this.cost || 0) < 9) this.redraw();
    else { // very full pages: slide the finished picture while moving, then sharpen it
      const o = this.shown, k = v.z / o.z;
      this.base.style.transform = 'translate(' + (v.x - o.x * k) + 'px,' + (v.y - o.y * k) + 'px) scale(' + k + ')';
      this.later = setTimeout(() => this.redraw(), 110);
    }
  }
  space(c) { const v = this.view, d = this.dpr; c.setTransform(d * v.z, 0, 0, d * v.z, d * v.x, d * v.y); const b = this.box(); if (b) { c.beginPath(); c.rect(b.x, b.y, b.w, b.h); c.clip(); } }
  wipe(c) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.base.width, this.base.height); }
  redraw() {
    if (!this.page || !this.W) return;
    const t = performance.now(), c = this.base.getContext('2d'), v = this.view;
    const a = -v.x / v.z, b = -v.y / v.z, r = a + this.W / v.z, d = b + this.H / v.z;
    c.save(); this.wipe(c); this.space(c);
    for (const s of this.page.strokes) { const q = bounds(s); if (q.x < r && q.x + q.w > a && q.y < d && q.y + q.h > b) drawStroke(c, s); }
    c.restore();
    this.base.style.transform = ''; this.shown = v; this.cost = performance.now() - t;
  }
  paintLive() {
    if (this.liveRaf) return;
    this.liveRaf = requestAnimationFrame(() => {
      this.liveRaf = 0;
      const c = this.top.getContext('2d');
      c.save(); this.wipe(c);
      if (this.live && this.live.p) { this.space(c); drawStroke(c, this.live, true); }
      c.restore();
    });
  }

  // ---- history: strokes and items are never changed in place, so a step is just two lists
  snap() { return { strokes: this.page.strokes, items: this.page.items }; }
  commit(change, quiet) {
    this.past.push(this.snap()); if (this.past.length > 200) this.past.shift();
    this.future = []; Object.assign(this.page, change);
    if (!quiet) { if (change.items) this.renderItems(); if (change.strokes) this.redraw(); }
    this.hintEl.hidden = true; this.on.change();
  }
  go(from, to) {
    if (document.activeElement && document.activeElement.tagName === 'TEXTAREA') document.activeElement.blur();
    const s = from.pop(); if (!s) return;
    to.push(this.snap()); Object.assign(this.page, s); this.sel = null;
    this.renderItems(); this.redraw(); this.paper(); this.on.change();
  }
  undo() { this.go(this.past, this.future); }
  redo() { this.go(this.future, this.past); }

  // ---- pointer handling
  at(e) {
    const r = this.stage.getBoundingClientRect(), v = this.view, sx = e.clientX - r.left, sy = e.clientY - r.top;
    return { sx, sy, x: (sx - v.x) / v.z, y: (sy - v.y) / v.z };
  }
  down(e) {
    if (!this.page) return;
    this.on.touch();
    const el = e.target.closest('.item');
    if (e.target.tagName === 'TEXTAREA' && this.tool === 'text') return;
    if (document.activeElement && document.activeElement.matches('textarea,input')) document.activeElement.blur();
    this.near = null;
    const pen = e.pointerType === 'pen', p = this.at(e);
    if (pen) {
      if (!this.penSeen) { this.penSeen = true; localStorage.setItem('pen', '1'); }
      this.penTime = Infinity; // a palm already resting on the glass must not move the page
      if (this.drag && this.drag.kind === 'pan' && this.drag.touch) { this.setView(this.drag.v); this.drag = null; }
      if (this.pinch) { this.setView(this.pinch.v); this.pinch = null; }
      this.fingers.clear();
    } else if (e.pointerType === 'touch') {
      if (this.penTime > e.timeStamp - 600 || (this.penSeen && Math.max(e.width, e.height) > 60)) return;
      this.fingers.set(e.pointerId, p);
      if (this.fingers.size === 2) {
        if (this.live) { this.live = null; sound.level(0); this.paintLive(); }
        if (this.drag && this.drag.undo) this.drag.undo();
        this.drag = null; this.pinch = this.span(); this.moved = true; return;
      }
      if (this.fingers.size > 2) return;
    }
    try { this.stage.setPointerCapture(e.pointerId); } catch (err) {}
    this.id = e.pointerId;
    const fingerMoves = e.pointerType === 'touch' && this.penSeen && localStorage.getItem('finger') !== 'draw';
    let tool = this.tool;
    if (pen && (e.buttons & 32 || e.buttons & 2)) tool = 'eraser'; // eraser end, or the side button held down
    if (tool === 'move' && el && this.page) {
      const i = this.page.items.find((q) => q.id === el.dataset.id), grip = e.target.closest('.grip');
      if (grip && grip.dataset.do === 'remove') { this.sel = null; this.commit({ items: this.page.items.filter((q) => q !== i) }); return; }
      this.select(i.id);
      this.drag = { kind: grip ? grip.dataset.do : 'item', i, n: i, p, c: { x: i.x + i.w / 2, y: i.y + i.h / 2 } };
      this.drag.undo = () => this.place(i);
      return;
    }
    if (tool === 'move' || e.button === 1 || fingerMoves) { this.select(null); this.drag = { kind: 'pan', p, v: this.view, touch: e.pointerType === 'touch', far: tool === 'move' || e.button === 1 }; return; }
    if (tool === 'text') { this.drag = { kind: 'text', p }; return; }
    if (tool === 'shape') {
      const sw = EDGE[this.width], i = { id: uid(), type: 'shape', ...this.shape, color: this.color, sw, x: round(p.x), y: round(p.y), w: 1, h: 1, r: 0 }, was = this.page.items;
      this.page.items = was.concat(i); this.renderItems(); this.hintEl.hidden = true;
      this.drag = { kind: 'draw', p, i, n: i, was, undo: () => { this.page.items = was; this.renderItems(); } }; return;
    }
    clearTimeout(this.pause); const script = tool === 'script'; if (script) tool = 'pen';
    sound.start(tool);
    this.last = p; this.lastT = e.timeStamp; this.speed = 0;
    if (tool === 'eraser') { this.live = { gone: new Set() }; this.rub(p, p); return; }
    this.live = { t: tool, c: this.color, k: THICK[this.width][0], s: pen ? 1 : 0, p: [round(p.x), round(p.y), pen ? round(e.pressure || 0.3, 100) : 0.5] };
    this.times = script ? [e.timeStamp] : null;
    this.hintEl.hidden = true; this.paintLive();
  }
  span() { const [a, b] = [...this.fingers.values()]; return { d: Math.hypot(a.sx - b.sx, a.sy - b.sy), x: (a.sx + b.sx) / 2, y: (a.sy + b.sy) / 2, v: this.view }; }
  move(e) {
    if (e.pointerType === 'pen' && e.buttons === 0) { this.penTime = e.timeStamp; return; }
    if (!this.page) return;
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, this.at(e));
    if (this.pinch) {
      if (this.fingers.size < 2) return;
      const o = this.pinch, n = this.span(), z = clampZ(o.v.z * n.d / Math.max(20, o.d));
      this.setView({ x: n.x - (o.x - o.v.x) * z / o.v.z, y: n.y - (o.y - o.v.y) * z / o.v.z, z }); return;
    }
    if (e.pointerId !== this.id) return;
    const g = this.drag, p = this.at(e);
    if (g) {
      if (g.kind === 'pan') {
        if (!g.far) { if (Math.hypot(p.sx - g.p.sx, p.sy - g.p.sy) < 8) return; g.far = true; g.p = p; }
        this.moved = true; this.setView({ x: g.v.x + p.sx - g.p.sx, y: g.v.y + p.sy - g.p.sy, z: g.v.z });
      } else if (g.kind === 'draw') { g.n = this.stretch(g.i, g.p, p, e.shiftKey); this.place(g.n); }
      else if (g.kind === 'wide' || g.kind === 'high') {
        const a = g.i.r * Math.PI / 180, dx = p.x - g.p.x, dy = p.y - g.p.y, along = g.kind === 'wide', d = along ? dx * Math.cos(a) + dy * Math.sin(a) : dy * Math.cos(a) - dx * Math.sin(a);
        const size = Math.max(g.i.type === 'text' ? g.i.size * 2 : 12, (along ? g.i.w : g.i.h) + d), q = (size - (along ? g.i.w : g.i.h)) / 2, cx = g.c.x + q * (along ? Math.cos(a) : -Math.sin(a)), cy = g.c.y + q * (along ? Math.sin(a) : Math.cos(a)), w = along ? size : g.i.w, h = along ? g.i.h : size;
        g.n = { ...g.i, w: round(w), h: round(h), x: round(cx - w / 2), y: round(cy - h / 2) }; this.place(g.n);
        if (g.i.type === 'text') { const t = this.els.get(g.i.id).querySelector('textarea'); t.parentNode.style.height = '0px'; g.n.h = round(Math.max(g.i.size * 1.3, t.scrollHeight)); g.n.x = g.i.r ? g.n.x : g.i.x; g.n.y = g.i.r ? g.n.y : g.i.y; this.place(g.n); }
      } else if (g.kind === 'item') { g.n = { ...g.i, x: round(g.i.x + p.x - g.p.x), y: round(g.i.y + p.y - g.p.y) }; this.place(g.n); }
      else if (g.kind === 'turn') {
        let r = g.i.r + (Math.atan2(p.y - g.c.y, p.x - g.c.x) - Math.atan2(g.p.y - g.c.y, g.p.x - g.c.x)) * 180 / Math.PI;
        r = ((r + 540) % 360) - 180; if (Math.abs(r) < 4) r = 0;
        g.n = { ...g.i, r: round(r) }; this.place(g.n);
      } else if (g.kind === 'grow') {
        const k = Math.max(0.1, Math.hypot(p.x - g.c.x, p.y - g.c.y) / Math.hypot(g.p.x - g.c.x, g.p.y - g.c.y));
        const w = Math.max(24, g.i.w * k), f = w / g.i.w, h = g.i.type === 'shape' && isLine(g.i.shape) ? g.i.h : g.i.h * f;
        g.n = { ...g.i, w: round(w), h: round(h), x: round(g.c.x - w / 2), y: round(g.c.y - h / 2), ...(g.i.type === 'text' ? { size: round(g.i.size * f) } : {}) }; this.place(g.n);
      }
      return;
    }
    if (!this.live) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const q of list.length ? list : [e]) {
      const n = this.at(q), far = Math.hypot(n.sx - this.last.sx, n.sy - this.last.sy);
      if (far < 0.8) continue;
      if (this.live.gone) this.rub(this.last, n);
      else this.live.p.push(round(n.x), round(n.y), e.pointerType === 'pen' ? round(q.pressure || 0.3, 100) : 0.5);
      if (this.times) this.times.push(q.timeStamp);
      this.speed = this.speed * 0.7 + 0.3 * far / Math.max(2, q.timeStamp - this.lastT); this.last = n; this.lastT = q.timeStamp;
    }
    sound.level(Math.min(1, this.speed / 1.1));
    clearTimeout(this.quiet); this.quiet = setTimeout(() => sound.level(0), 70);
    if (this.live.p) this.paintLive();
  }
  up(e, cancelled) {
    if (e.pointerType === 'pen') this.penTime = e.timeStamp;
    this.fingers.delete(e.pointerId);
    if (this.pinch) { if (!this.fingers.size) this.pinch = null; return; }
    if (e.pointerId !== this.id) return;
    this.id = null; sound.level(0);
    const g = this.drag, l = this.live; this.drag = null; this.live = null;
    if (g) {
      if (cancelled) { if (g.undo) g.undo(); return; }
      if (g.kind === 'draw') {
        let n = g.n; const line = isLine(n.shape);
        if (Math.max(n.w, line ? 0 : n.h) < 14 / this.view.z) { const s = round(150 / Math.max(0.6, this.view.z)), h = line ? g.lh || Math.max(26, n.sw * 5) : s; n = { ...g.i, w: s, h, x: round(g.p.x - s / 2), y: round(g.p.y - h / 2) }; }
        this.page.items = g.was; this.commit({ items: g.was.concat(n) }); this.on.tool('move'); this.select(n.id); return;
      }
      if (g.n && g.n !== g.i) this.commit({ items: this.page.items.map((q) => q === g.i ? g.n : q) });
      if (g.kind === 'text') this.addText(g.p);
      return;
    }
    if (!l) return;
    if (l.gone) { if (l.gone.size) { const keep = this.page.strokes.filter((s) => !l.gone.has(s)); this.commit({ strokes: keep }); } return; }
    if (!cancelled || l.p.length > 9) {
      this.commit({ strokes: this.page.strokes.concat(l) }, true);
      const c = this.base.getContext('2d'); c.save(); this.space(c); drawStroke(c, l); c.restore();
      if (this.times) { this.ink.push({ s: l, p: l.p, at: this.times }); this.times = null; }
    }
    if (this.ink.length) this.pause = setTimeout(() => this.convert(), 800);
    if (this.liveRaf) { cancelAnimationFrame(this.liveRaf); this.liveRaf = 0; }
    this.wipe(this.top.getContext('2d'));
  }
  // ---- handwriting to text: reads what was written once the pen rests
  convert(again) {
    const ink = again || this.ink, page = this.page; if (!again) this.ink = [];
    if (!ink.length || !page) return;
    this.queue = (this.queue || Promise.resolve()).then(async () => {
      const there = () => this.page === page && ink.every((q) => page.strokes.includes(q.s));
      if (!there()) return;
      const f = page.items.find((i) => i.id === this.flow), text = await this.on.read(ink, f ? f.text : '', () => this.convert(ink));
      if (text && there()) this.write(ink.map((q) => q.s), text);
    });
  }
  write(strokes, text) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const s of strokes) for (let i = 0; i < s.p.length; i += 3) { a = Math.min(a, s.p[i]); c = Math.max(c, s.p[i]); b = Math.min(b, s.p[i + 1]); d = Math.max(d, s.p[i + 1]); }
    const x = this.top.getContext('2d'), { font, size } = this.font, color = strokes[0].c, lh = size * 1.3, box = this.box();
    const measure = (t) => { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.font = size + 'px "' + font + '", Kalam, sans-serif'; const r = t.split('\n').map((l) => x.measureText(l).width); x.restore(); return r; };
    const count = (t, w) => { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.font = size + 'px "' + font + '", Kalam, sans-serif'; const r = wrap(x, t, w); const end = x.measureText(r[r.length - 1]).width; x.restore(); return [r.length, end]; };
    const keep = this.page.strokes.filter((s) => !strokes.includes(s)), mid = (b + d) / 2;
    const f = this.page.items.find((i) => i.id === this.flow);
    let join = null;
    if (f && f.font === font && f.size === size && f.color === color && !f.r) {
      const end = count(f.text, f.w)[1], foot = f.y + f.h;
      if (mid > foot - lh * 1.5 && mid < foot + lh * 0.6 && a > f.x + end - size) join = ' ';
      else if (mid >= foot && b < foot + Math.max(lh * 2, (d - b) * 1.5) && Math.abs(a - f.x) < Math.max(size * 4, 120)) join = '\n';
    }
    const left = join ? f.x : a, all = join ? f.text + join + text : text, natural = Math.max(...measure(all)) + size * 0.3;
    const edge = box ? box.x + box.w - 24 : left + 900;
    const start = join || natural <= edge - left ? left : Math.max(box ? box.x + 24 : left, edge - natural), w = round(Math.max(size, Math.min(natural, edge - start)));
    const n = { id: uid(), type: 'text', text: all, font, size, color, x: round(start), y: round(join ? f.y : mid - lh / 2 * text.split('\n').length), w, h: round(count(all, w)[0] * lh), r: 0 };
    if (join) n.id = f.id;
    this.commit({ strokes: keep, items: join ? this.page.items.map((i) => i === f ? n : i) : this.page.items.concat(n) });
    this.flow = n.id; this.els.get(n.id).classList.add('fresh');
  }
  rub(a, b) {
    const near = 12 / this.view.z, g = this.live.gone, before = g.size, n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / near));
    for (const s of this.page.strokes) {
      if (g.has(s)) continue;
      const q = bounds(s);
      hit: for (let k = 0; k <= n; k++) {
        const x = a.x + (b.x - a.x) * k / n, y = a.y + (b.y - a.y) * k / n;
        if (x < q.x - near || x > q.x + q.w + near || y < q.y - near || y > q.y + q.h + near) continue;
        for (let i = 0; i < s.p.length; i += 3) {
          const j = Math.min(i + 3, s.p.length - 3), ax = s.p[i], ay = s.p[i + 1], dx = s.p[j] - ax, dy = s.p[j + 1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
          if (Math.hypot(ax + dx * t - x, ay + dy * t - y) < near + (s.t === 'highlighter' ? 8 : 2) * s.k) { g.add(s); break hit; }
        }
      }
    }
    if (g.size > before) { const full = this.page.strokes; this.page.strokes = full.filter((s) => !g.has(s)); this.redraw(); this.page.strokes = full; }
  }

  // ---- images, stickers and text
  setTool(t) { if (this.ink.length) { clearTimeout(this.pause); this.convert(); } if (t !== 'text') this.near = null;
    this.tool = t; this.stage.dataset.mode = t; if (t !== 'move') this.select(null); }
  select(id) { this.sel = id; for (const [k, el] of this.els) el.classList.toggle('sel', k === id); this.on.select(this.page && this.page.items.find((i) => i.id === id)); }
  stretch(i, a, b, even) { // the shape between where the pen went down and where it is now
    let dx = b.x - a.x, dy = b.y - a.y;
    if (isLine(i.shape)) {
      const h = Math.max(26, i.sw * 5), w = Math.max(1, Math.hypot(dx, dy)); let r = Math.atan2(dy, dx) * 180 / Math.PI; const near = Math.round(r / 45) * 45; if (Math.abs(r - near) < (even ? 23 : 3.5)) r = near;
      const t = r * Math.PI / 180, cx = a.x + Math.cos(t) * w / 2, cy = a.y + Math.sin(t) * w / 2; return { ...i, w: round(w), h, r: round(r), x: round(cx - w / 2), y: round(cy - h / 2) };
    }
    const w = Math.abs(dx), h = Math.abs(dy); if (even || Math.abs(w - h) < Math.max(w, h) * 0.07) { const s = Math.max(w, h); dx = dx < 0 ? -s : s; dy = dy < 0 ? -s : s; }
    return { ...i, x: round(Math.min(a.x, a.x + dx)), y: round(Math.min(a.y, a.y + dy)), w: round(Math.max(1, Math.abs(dx))), h: round(Math.max(1, Math.abs(dy))) };
  }
  change(id, how) { const i = this.page.items.find((q) => q.id === id); if (!i) return; const n = { ...i, ...how }; this.commit({ items: this.page.items.map((q) => q === i ? n : q) }); this.select(id); }
  order(id, front) { const i = this.page.items.find((q) => q.id === id), rest = this.page.items.filter((q) => q !== i); this.commit({ items: front ? rest.concat(i) : [i, ...rest] }); this.select(id); }
  copy(id) { const i = this.page.items.find((q) => q.id === id), n = { ...i, id: uid(), x: round(i.x + 24), y: round(i.y + 24) }; this.commit({ items: this.page.items.concat(n) }); this.select(n.id); }
  cropTo(id, c) { // keep what stays visible exactly where it was on the page
    const i = this.page.items.find((q) => q.id === id), o = i.crop || { x: 0, y: 0, w: 1, h: 1 }, k = c.all ? { x: 0, y: 0, w: 1, h: 1 } : c, W = i.w / o.w, H = i.h / o.h, a = i.r * Math.PI / 180;
    const dx = (k.x + k.w / 2 - o.x - o.w / 2) * W, dy = (k.y + k.h / 2 - o.y - o.h / 2) * H, cx = i.x + i.w / 2 + dx * Math.cos(a) - dy * Math.sin(a), cy = i.y + i.h / 2 + dx * Math.sin(a) + dy * Math.cos(a), w = W * k.w, h = H * k.h;
    this.change(id, { crop: c.all ? null : c, w: round(w), h: round(h), x: round(cx - w / 2), y: round(cy - h / 2) });
  }
  place(i) {
    const el = this.els.get(i.id); if (!el) return;
    Object.assign(el.style, { left: i.x + 'px', top: i.y + 'px', width: i.w + 'px', height: i.h + 'px', transform: 'rotate(' + i.r + 'deg)' });
    const s = el.querySelector('.shape'), m = el.querySelector('.frame img');
    if (s) { const q = s.firstChild, line = isLine(i.shape); s.setAttribute('viewBox', '0 0 ' + i.w + ' ' + i.h); q.setAttribute('d', shapePath(i.shape, i.w, i.h, i.sw)); q.setAttribute('stroke', i.color); q.setAttribute('stroke-width', i.sw); q.setAttribute('stroke-dasharray', dash(i.shape, i.sw).join(' ')); q.setAttribute('fill', line || i.fill === 'none' ? 'none' : i.color); q.setAttribute('fill-opacity', i.fill === 'soft' ? 0.24 : 1); }
    if (m) { const c = i.crop || { x: 0, y: 0, w: 1, h: 1 }; Object.assign(m.style, { width: 100 / c.w + '%', height: 100 / c.h + '%', left: -c.x / c.w * 100 + '%', top: -c.y / c.h * 100 + '%' }); m.parentNode.style.clipPath = clipCss(i.crop); }
    const t = el.querySelector('textarea');
    if (t) { Object.assign(t.style, { font: i.size + 'px/1.3 "' + i.font + '", Kalam, sans-serif', color: i.color }); if (t.value !== i.text && document.activeElement !== t) t.value = i.text; }
  }
  renderItems() {
    const keep = new Set(this.page.items.map((i) => i.id));
    for (const [id, el] of this.els) if (!keep.has(id)) { el.remove(); this.els.delete(id); }
    for (const i of this.page.items) {
      if (!this.els.has(i.id)) {
        const el = document.createElement('div'); el.className = 'item'; el.dataset.id = i.id;
        if (i.type === 'text') { const t = document.createElement('textarea'); t.setAttribute('aria-label', 'Text box'); t.spellcheck = false; t.value = i.text; this.wire(t, i.id); el.append(t); }
        else if (i.type === 'shape') { el.innerHTML = '<svg class="shape" preserveAspectRatio="none" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round"/></svg>'; if (isLine(i.shape)) el.classList.add('line'); }
        else { const f = document.createElement('div'), m = document.createElement('img'); f.className = 'frame'; m.alt = i.name || ''; m.draggable = false; srcOf(i).then((s) => { m.src = s; }); f.append(m); el.append(f); }
        el.classList.add('is-' + i.type);
        el.insertAdjacentHTML('beforeend', '<button class="grip del" data-do="remove" aria-label="Delete"><svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15"/></svg></button><button class="grip turn" data-do="turn" aria-label="Turn"><svg viewBox="0 0 20 20"><path d="M15.5 7A6.5 6.5 0 1 0 16.5 11M16 3v4.500h-4.5"/></svg></button><button class="grip grow" data-do="grow" aria-label="Resize"><svg viewBox="0 0 20 20"><path d="M4 9V4h5M16 11v5h-5M4 4l12 12"/></svg></button>');
        if (i.type === 'shape' || i.type === 'text') el.insertAdjacentHTML('beforeend', '<button class="grip wide" data-do="wide" aria-label="Make wider or narrower"></button><button class="grip high" data-do="high" aria-label="Make taller or shorter"></button>');
        this.els.set(i.id, el);
      }
      const el = this.els.get(i.id); this.holder.append(el); this.place(i); el.classList.toggle('sel', i.id === this.sel);
    }
  }
  middle() { const m = this.room(), v = this.view; return { x: ((m.l + this.W - m.r) / 2 - v.x) / v.z, y: ((m.t + this.H - m.b) / 2 - v.y) / v.z }; }
  addPicture(type, src, name, w, ratio) {
    const m = this.middle(), k = this.page.items.length % 5 * 16 - 32, id = uid();
    w = round(Math.min(w, (this.W * 0.7) / this.view.z)); const h = round(w * ratio);
    this.sel = id;
    this.commit({ items: this.page.items.concat({ id, type, src, name, x: round(m.x - w / 2 + k), y: round(m.y - h / 2 + k), w, h, r: 0 }) });
    this.on.tool('move'); this.select(id);
  }
  addText(p) {
    const id = uid(), f = this.font, b = this.box();
    const w = b ? Math.max(120, Math.min(360, b.x + b.w - p.x - 12)) : 360;
    const i = { id, type: 'text', text: '', font: f.font, size: f.size, color: this.color, x: round(p.x), y: round(p.y - f.size * 0.65), w, h: round(f.size * 1.3), r: 0 };
    this.fresh = id; this.page.items = this.page.items.concat(i); this.renderItems(); this.hintEl.hidden = true;
    this.els.get(id).querySelector('textarea').focus({ preventScroll: true });
  }
  wire(t, id) {
    const find = () => this.page.items.find((i) => i.id === id);
    let before = null;
    t.addEventListener('focus', () => { before = this.page.items; this.sel = null; this.on.select(find()); });
    t.addEventListener('input', () => {
      const i = find(); if (!i) return;
      t.parentNode.style.height = '0px'; const h = Math.max(i.size * 1.3, t.scrollHeight);
      this.page.items = this.page.items.map((q) => q === i ? { ...i, text: t.value, h: round(h) } : q); this.place(find()); this.on.change();
    });
    t.addEventListener('blur', () => {
      const i = find(), isNew = this.fresh === id, was = isNew ? before.filter((q) => q.id !== id) : before; this.fresh = null;
      if (!i) return;
      if (i.text.trim()) this.near = id;
      const now = i.text.trim() ? this.page.items : this.page.items.filter((q) => q !== i);
      this.page.items = was;
      const old = was.find((q) => q.id === id);
      if (now.length === was.length && old && old.text === i.text && old.font === i.font && old.size === i.size && old.color === i.color) this.renderItems();
      else if (!old && !i.text.trim()) this.renderItems();
      else this.commit({ items: now });
    });
  }
  restyle(change) { // font, size or colour for the text being edited or selected
    const a = document.activeElement, editing = a && a.tagName === 'TEXTAREA' && a.closest('.item'), id = editing ? editing.dataset.id : this.sel || this.near;
    const i = this.page && this.page.items.find((q) => q.id === id);
    if (i && i.type === 'shape' && change.color) { this.change(id, { color: change.color }); return true; }
    if (!i || i.type !== 'text') return false;
    const n = { ...i, ...change }, items = this.page.items.map((q) => q === i ? n : q), t = this.els.get(id).querySelector('textarea');
    this.place(n); t.parentNode.style.height = '0px'; n.h = round(Math.max(n.size * 1.3, t.scrollHeight));
    if (editing) { this.page.items = items; this.place(n); this.on.change(); } else this.commit({ items });
    this.on.select(n); return true;
  }
  setPage(change) { // size, orientation or paper
    const p = this.page, v = this.view, old = this.box(), c = contentBox({ strokes: p.strokes, items: p.items, size: 'Infinite' });
    Object.assign(p, change);
    const b = pageBox(p);
    if (('size' in change || 'landscape' in change) && b) {
      const m = c || { x: (this.W / 2 - v.x) / v.z, y: (this.H / 2 - v.y) / v.z, w: 0, h: 0 };
      const fits = old && m.x >= old.x && m.y >= old.y && m.x + m.w <= old.x + b.w && m.y + m.h <= old.y + b.h;
      // stay put if the writing still fits; keep its top-left on the page when it is too big
      if (!fits && !(old && !c)) {
      p.ox = round(m.w > b.w ? m.x - 20 : m.x + m.w / 2 - b.w / 2); p.oy = round(m.h > b.h ? m.y - 20 : m.y + m.h / 2 - b.h / 2); }
      if (c && (c.w > b.w || c.h > b.h)) this.on.spill();
    }
    if ('size' in change || 'landscape' in change) this.fit(); else this.paper();
    this.on.change();
  }
}
