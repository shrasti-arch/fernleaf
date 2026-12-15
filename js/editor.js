import { drawStroke, bounds, contentBox, wrap } from './draw.js';
import { pageBox, THICK, EDGE } from './data.js';
import { blobUrl, uid } from './db.js';
import * as sound from './sound.js';
import { path as shapePath, dash, isLine } from './shapes.js';
import { clipCss } from './crop.js';

const MIN = 0.1, MAX = 6, clampZ = (z) => Math.max(MIN, Math.min(MAX, z));
const round = (n, k = 10) => Math.round(n * k) / k;
export const srcOf = async (i) => i.type === 'sticker' ? 'stickers/' + i.src + '.svg' : blobUrl(i.src);

const cutter = window.Intl && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const split = (t) => cutter ? [...cutter.segment(t)].map((g) => g.segment) : [...t]; // letters, with their accents and vowel signs
const local = (i, x, y) => { const t = -i.r * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), dx = x - i.x - i.w / 2, dy = y - i.y - i.h / 2; return [dx * c - dy * s + i.w / 2, dx * s + dy * c + i.h / 2]; };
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
    this.fingers.clear(); this.ink = []; this.flow = null; this.gap = ''; this.styled = false; this.near = null; clearTimeout(this.pause);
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
    if (e.target.tagName === 'TEXTAREA' && (this.tool === 'text' || (e.target === document.activeElement && (e.pointerType === 'touch' || this.tool === 'move')))) return;
    if (document.activeElement && document.activeElement.matches('textarea,input')) document.activeElement.blur();
    if (this.near) { this.near = null; this.on.select(null); }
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
      if (this.fingers.size === 2) { this.unhold();
        if (this.live) { this.live = null; this.unrub(); sound.level(0); this.paintLive(); }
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
      const again = this.sel === i.id; this.select(i.id);
      this.drag = { kind: grip ? grip.dataset.do : 'item', again, t: e.timeStamp, i, n: i, p, c: { x: i.x + i.w / 2, y: i.y + i.h / 2 } };
      this.drag.undo = () => this.place(i); if (!grip) this.hold(p);
      return;
    }
    if (tool === 'move' || e.button === 1 || fingerMoves) { this.select(null); this.drag = { kind: 'pan', p, t: e.timeStamp, rest: this.penTime, v: this.view, touch: e.pointerType === 'touch', far: tool === 'move' || e.button === 1 }; if (e.button !== 1) this.hold(p); return; }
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
    const g = this.drag, p = this.at(e); if (this.held && Math.hypot(p.sx - this.held.p.sx, p.sy - this.held.p.sy) > 8) this.unhold();
    if (g) {
      if (g.kind === 'pan') {
        if (!g.far) { if (Math.hypot(p.sx - g.p.sx, p.sy - g.p.sy) < 8) return; g.far = true; g.p = p; }
        this.moved = true; this.setView({ x: g.v.x + p.sx - g.p.sx, y: g.v.y + p.sy - g.p.sy, z: g.v.z });
      } else if (g.kind === 'draw') { g.n = this.stretch(g.i, g.p, p, e.shiftKey); this.place(g.n); }
      else if (g.kind === 'wide' || g.kind === 'high') {
        const a = g.i.r * Math.PI / 180, dx = p.x - g.p.x, dy = p.y - g.p.y, along = g.kind === 'wide', d = along ? dx * Math.cos(a) + dy * Math.sin(a) : dy * Math.cos(a) - dx * Math.sin(a);
        const size = Math.max(g.i.type === 'text' ? g.i.size * 2 : 12, (along ? g.i.w : g.i.h) + d), q = (size - (along ? g.i.w : g.i.h)) / 2, cx = g.c.x + q * (along ? Math.cos(a) : -Math.sin(a)), cy = g.c.y + q * (along ? Math.sin(a) : Math.cos(a)), w = along ? size : g.i.w, h = along ? g.i.h : size;
        g.n = { ...g.i, w: round(w), h: round(h), x: round(cx - w / 2), y: round(cy - h / 2) }; this.place(g.n);
        if (g.i.type === 'text') { delete g.n.auto; const t = this.els.get(g.i.id).querySelector('textarea'); t.parentNode.style.height = '0px'; g.n.h = round(Math.max(g.i.size * 1.3, t.scrollHeight)); g.n.x = g.i.r ? g.n.x : g.i.x; g.n.y = g.i.r ? g.n.y : g.i.y; this.place(g.n); }
      } else if (g.kind === 'item') { if (!g.far) { if (Math.hypot(p.sx - g.p.sx, p.sy - g.p.sy) < 6) return; g.far = true; g.p = p; } g.n = { ...g.i, x: round(g.i.x + p.x - g.p.x), y: round(g.i.y + p.y - g.p.y) }; this.place(g.n); }
      else if (g.kind === 'turn') {
        let r = g.i.r + (Math.atan2(p.y - g.c.y, p.x - g.c.x) - Math.atan2(g.p.y - g.c.y, g.p.x - g.c.x)) * 180 / Math.PI;
        r = ((r + 540) % 360) - 180; if (Math.abs(r) < 4) r = 0;
        g.n = { ...g.i, r: round(r) }; this.place(g.n);
      } else if (g.kind === 'grow') {
        const k = Math.max(0.1, Math.hypot(p.x - g.c.x, p.y - g.c.y) / Math.hypot(g.p.x - g.c.x, g.p.y - g.c.y));
        const w = Math.max(24, g.i.w * k), f = w / g.i.w, h = g.i.type === 'shape' && isLine(g.i.shape) ? g.i.h : g.i.h * f;
        g.n = { ...g.i, w: round(w), h: round(h), x: round(g.c.x - w / 2), y: round(g.c.y - h / 2), ...(g.i.type === 'text' ? { size: round(g.i.size * f) } : {}) }; delete g.n.want; this.place(g.n);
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
    this.unhold(); if (e.pointerType === 'pen') this.penTime = e.timeStamp;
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
      // a finger tap on words brings up the keyboard there; so does a second tap with the pen or mouse
      if ((g.kind === 'item' && !g.far || g.kind === 'pan' && g.touch && this.tool !== 'move' && !g.far) && e.timeStamp - g.t < 450 && !this.ink.length && !(g.touch && g.rest > g.t - 1200)) {
        const t = this.textAt(g.p.x, g.p.y); if (t && (e.pointerType === 'touch' || g.again && t === g.i)) this.edit(t.id, g.p);
      }
      return;
    }
    if (!l) return;
    if (l.gone) {
      this.unrub(); const keep = this.page.strokes.filter((s) => !l.gone.has(s));
      if (l.cut && l.cut.size) this.rewrite(new Map([...l.cut].map(([id, c]) => [id, this.without(this.page.items.find((i) => i.id === id), c)])), keep);
      else if (l.gone.size) this.commit({ strokes: keep });
      this.ink = this.ink.filter((q) => this.page.strokes.includes(q.s)); if (this.ink.length) this.pause = setTimeout(() => this.convert(), 800);
      return;
    }
    if (this.times && !this.ink.length) { // a tap on words with this pen picks them, so they can be changed
      const X = l.p.filter((_, k) => k % 3 === 0), Y = l.p.filter((_, k) => k % 3 === 1), x = X[0], y = Y[0], small = Math.max(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)) < 7 / this.view.z;
      const t = small && [...this.page.items].reverse().find((i) => i.type === 'text' && !i.r && x > i.x - 4 && x < i.x + i.w - i.size * 0.35 && y > i.y && y < i.y + i.h);
      const out = !small && this.struck(l);
      if (out) {
        this.times = null; if (this.liveRaf) { cancelAnimationFrame(this.liveRaf); this.liveRaf = 0; } this.wipe(this.top.getContext('2d'));
        this.rewrite(new Map([[out[0].id, this.without(out[0], out[1])]])); return;
      }
      if (t && e.pointerType === 'touch') { this.times = null; if (this.liveRaf) { cancelAnimationFrame(this.liveRaf); this.liveRaf = 0; } this.wipe(this.top.getContext('2d')); this.edit(t.id, { x, y }); return; }
      if (t) { this.times = null; if (this.liveRaf) { cancelAnimationFrame(this.liveRaf); this.liveRaf = 0; } this.wipe(this.top.getContext('2d')); this.on.tool('move'); this.select(t.id); return; }
    }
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
      const f = this.words(), text = await this.on.read(ink, f ? f.text : '', () => this.convert(ink));
      const font = (f || this.font).font; // measure with the real letters, not a stand-in
      await Promise.race([Promise.all([font, this.font.font, 'Kalam'].map((n) => document.fonts.load('32px "' + n + '"', text || 'a').catch(() => {}))), new Promise((ok) => setTimeout(ok, 2500))]);
      if (text && there()) this.write(ink.map((q) => q.s), text);
    });
  }
  write(strokes, text) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const s of strokes) for (let i = 0; i < s.p.length; i += 3) { a = Math.min(a, s.p[i]); c = Math.max(c, s.p[i]); b = Math.min(b, s.p[i + 1]); d = Math.max(d, s.p[i + 1]); }
    const rows = text.split('\n').length; text = text.replace(/\s*\n\s*/g, ' '); // only Enter starts a new line
    const color = strokes[0].c, box = this.box(), mid = b + (d - b) / rows / 2, keep = this.page.strokes.filter((s) => !strokes.includes(s)), f = this.words(), gap = this.gap;
    const font = (!f || this.styled ? this.font : f).font, size = !f || this.styled ? this.font.size : f.want || f.size;
    let n, join = false;
    if (f) { // carry on from the last word, wherever this was written
      const end = this.lines(f.text, f.font, f.size, f.w).end, back = f.back || 0, edge = this.limit(f), glue = gap || (/^[.,!?;:)।]/.test(text) ? '' : ' ');
      join = f.font === font && (f.want || f.size) === size && f.color === color && !(back && (gap || this.wide(f.text + glue + text, font, size) > edge - f.x));
      if (join) n = this.lay({ ...f, text: f.text + glue + text }, true);
      else { // another font, size or colour is its own piece of text, set right after
        const x = f.x + end + size * 0.25, beside = !gap && !f.r && x + this.wide(text, font, size) <= edge, left = f.x - back;
        n = this.lay({ type: 'text', text, font, size, color, x: beside ? x : left, y: beside ? f.y + f.h - f.size * 0.35 - size * 0.95 : f.y + f.h + Math.max(0, gap.length - 1) * size * 1.3, r: 0, auto: 1, after: f.id, ...(beside ? { back: round(x - left) } : {}) }, true);
      }
    } else n = this.lay({ type: 'text', text, font, size, color, x: a, y: mid - size * 0.65, r: 0, auto: 1 });
    if (!join) n.id = uid();
    this.commit({ strokes: keep, items: join ? this.page.items.map((i) => i === f ? n : i) : this.page.items.concat(n) });
    this.flow = n.id; this.gap = ''; this.styled = false; this.font = { font, size }; if (!join) { const el = this.els.get(n.id); el.classList.add('fresh'); setTimeout(() => el.classList.remove('fresh'), 400); }
    const real = this.els.get(n.id).querySelector('textarea').scrollHeight; // never hide a line
    if (real > n.h + n.size * 0.6) { n.h = round(real); this.place(n); }
    if (box && n.y + n.h > box.y + box.h) this.on.full();
    // until the pen writes again, the font and size at the bottom belong to these words
    if (this.tool === 'script' && !this.live) { this.near = n.id; this.on.select(null); }
    this.caret();
  }
  words() { return this.page && this.page.items.find((i) => i.id === this.flow && i.type === 'text'); } // the text the pen is adding to
  limit(i) { const q = !i.r && this.inside(i.x + 4, i.y + i.h / 2), b = this.box(); return q ? q.x + q.w : b ? b.x + b.w - 24 : i.x - (i.back || 0) + 900; }
  lay(i, going) { // sizes a box to its words: inside the shape it is in, or up to the edge of the page
    const n = { ...i }, size = i.want || i.size, { text, font } = i; delete n.want;
    let x = i.x, y = i.y, at = size, w;
    if (i.r || !i.auto) { // turned, or given its own width by hand
      w = i.auto ? Math.max(size, Math.min(this.wide(text, font, size), Math.max(i.w, 360))) : i.w;
    } else {
      const room = this.inside(x + 4, i.h ? y + i.h / 2 : y + size * 0.65);
      if (room) { // keep the words in the shape, a little smaller if they need to be
        const full = room.x + room.w, rows = text.split('\n').length, one = (z) => this.wide(text, font, z), line = (z) => one(z) <= room.w && rows * z * 1.3 <= room.h, fits = (z) => { const l = this.lines(text, font, z, room.w); return l.word <= room.w && l.n * z * 1.3 <= room.h; };
        while (at > size * 0.7 && !line(at)) at *= 0.97;
        if (!line(at)) { at = size; while (at > 10.7 && !fits(at)) at *= 0.97; }
        at = at === size ? size : Math.floor(at * 1.5) / 1.5; // whole and half points
        x = Math.max(room.x, Math.min(x, full - Math.min(room.w, one(at)))); w = Math.min(one(at), full - x);
        y = Math.max(room.y, Math.min(y, room.y + room.h - this.lines(text, font, at, w).n * at * 1.3));
      } else {
        const box = this.box(), edge = this.limit({ ...i, h: i.h || size * 1.3 }), natural = this.wide(text, font, size), least = box ? (going ? Math.min(natural, box.w * 0.45) : natural) : 0;
        if (box && !i.back && edge - x < least) x = Math.max(box.x + 24, edge - least);
        w = Math.max(size, Math.min(natural, edge - x));
      }
    }
    const h = this.lines(text, font, at, w).n * at * 1.3;
    if (i.r && i.w) { const t = i.r * Math.PI / 180, c = Math.cos(t), q = Math.sin(t), p = (w - i.w) / 2, u = (h - i.h) / 2; x += p * c - u * q - p; y += p * q + u * c - u; } // the first letter stays put
    if (at !== size) n.want = size;
    return Object.assign(n, { size: round(at, 100), x: round(x), y: round(y), w: round(w), h: round(h) });
  }
  caret() { // shows where the next words will go
    const el = this.mark = this.mark || this.world.appendChild(Object.assign(document.createElement('i'), { className: 'caret' })), f = this.tool === 'script' && this.words();
    el.hidden = !f || !!f.r; if (el.hidden) return;
    const n = this.gap.length, s = this.styled ? this.font.size : f.size;
    Object.assign(el.style, { left: (n ? f.x - (f.back || 0) : f.x + this.lines(f.text, f.font, f.size, f.w).end + f.size * 0.12) + 'px', top: (n ? f.y + f.h + (n - 1) * s * 1.3 : f.y + f.h - f.size * 1.3) + s * 0.15 + 'px', height: (n ? s : f.size) + 'px' });
  }
  after(fn) { if (this.ink.length) { clearTimeout(this.pause); this.convert(); } const page = this.page; this.queue = (this.queue || Promise.resolve()).then(() => { if (this.page === page) { fn(); this.caret(); } }); } // once everything written so far has been read
  enter() { this.after(() => { if (!this.words()) return; this.gap += '\n'; this.near = null; this.on.select(null); }); }
  newSpot() { this.after(() => { this.flow = null; this.gap = ''; this.near = null; this.on.select(null); }); }
  backspace() { // the last thing written: handwriting not read yet, then an Enter, then a word
    if (this.ink.length) { clearTimeout(this.pause); const s = this.ink.map((q) => q.s); this.ink = []; return this.commit({ strokes: this.page.strokes.filter((q) => !s.includes(q)) }); }
    this.after(() => {
      const f = this.words(); if (!f) return;
      if (this.gap) { this.gap = this.gap.slice(1); return; }
      const t = f.text.replace(/\S+\s*$/, ''), near = this.near; this.gap = (t.match(/\n*$/) || [''])[0];
      this.rewrite(new Map([[f.id, t.trimEnd()]]));
      if (!this.words()) { this.flow = f.after; this.gap = ''; if (!this.words()) this.flow = null; if (near) this.near = this.flow; this.on.select(null); }
    });
  }
  rewrite(texts, strokes) { // new wording for some text boxes; an empty one goes away
    const items = this.page.items.filter((i) => texts.get(i.id) !== '').map((i) => texts.has(i.id) ? this.lay({ ...i, text: texts.get(i.id) }, true) : i);
    this.commit({ items, ...(strokes ? { strokes } : {}) });
  }
  spots(i) { // where each word of a text box is
    const x = this.ruler(i.font, i.size), out = []; let at = 0, row = 0;
    for (const para of i.text.split('\n')) {
      for (const line of wrap(x, para, i.w)) {
        for (const m of line.matchAll(/\S+/g)) {
          let a = at + m.index, b = a + m[0].length; while (a && /\S/.test(i.text[a - 1])) a--; while (b < i.text.length && /\S/.test(i.text[b])) b++;
          const left = (k) => x.measureText(line.slice(0, m.index + k)).width, letters = []; let k = 0;
          for (const g of split(m[0])) { letters.push({ a: at + m.index + k, b: at + m.index + k + g.length, x: left(k), w: left(k + g.length) - left(k) }); k += g.length; }
          out.push({ a, b, letters, x: left(0), w: x.measureText(m[0]).width, y: row * i.size * 1.3, h: i.size * 1.3 });
        }
        at += line.length; row++;
      }
      at++;
    }
    return out;
  }
  rubWords(a, b) { // the eraser takes the letters it passes over
    const L = this.live, n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * this.view.z / 2)); L.spots = L.spots || new Map(); L.cut = L.cut || new Map();
    for (const i of this.page.items) {
      if (i.type !== 'text') continue;
      if (!L.spots.has(i.id)) L.spots.set(i.id, this.spots(i));
      for (let k = 0; k <= n; k++) {
        const [x, y] = local(i, a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n);
        for (const q of L.spots.get(i.id)) {
          if (x < q.x || x > q.x + q.w || y < q.y + q.h * 0.1 || y > q.y + q.h * 0.95) continue;
          const m = q.letters.find((m) => !m.gone && x >= m.x && x <= m.x + m.w); if (!m) continue;
          if (!L.cut.has(i.id)) L.cut.set(i.id, new Map()); L.cut.get(i.id).set(m.a, m.b); m.gone = true;
          const el = document.createElement('i'); el.className = 'rubbed'; Object.assign(el.style, { left: m.x + 'px', top: q.y + q.h * 0.08 + 'px', width: m.w + 'px', height: q.h * 0.84 + 'px' }); this.els.get(i.id).append(el);
        }
      }
    }
  }
  struck(l) { // words crossed out with the A pen: one straight line through them, or a scribble over them
    const P = []; for (let k = 0; k < l.p.length; k += 3) P.push([l.p[k], l.p[k + 1]]);
    for (const i of [...this.page.items].reverse()) {
      if (i.type !== 'text') continue;
      const Q = P.map((p) => local(i, p[0], p[1])), X = Q.map((p) => p[0]), Y = Q.map((p) => p[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), w = x1 - x0;
      if (x1 < 0 || x0 > i.w || y1 < 0 || y0 > i.h) continue;
      let long = 0, turns = 0, way = 0, from = X[0], tip = X[0];
      for (let k = 1; k < Q.length; k++) {
        long += Math.hypot(X[k] - X[k - 1], Y[k] - Y[k - 1]);
        if (!way) { if (Math.abs(X[k] - from) > w * 0.35) { way = Math.sign(X[k] - from); tip = X[k]; } } else if ((X[k] - tip) * way > 0) tip = X[k]; else if ((tip - X[k]) * way > w * 0.35) { turns++; way = -way; tip = X[k]; }
      }
      const line = long < w * 1.25 && y1 - y0 < w * 0.4 && y1 - y0 < i.size * 0.9, mid = (y0 + y1) / 2, scribble = turns >= 3 && y1 - y0 < i.size * 2;
      if (!line && !scribble) continue;
      const cut = new Map();
      for (const q of this.spots(i)) if (mid > q.y + q.h * 0.2 && mid < q.y + q.h * 0.88 && Math.min(x1, q.x + q.w) - Math.max(x0, q.x) >= q.w * 0.6 && w > Math.min(i.size * 0.9, q.w * 0.9)) cut.set(q.a, q.b);
      if (cut.size) return [i, cut];
    }
    return null;
  }
  unrub() { for (const el of this.holder.querySelectorAll('.rubbed')) el.remove(); }
  without(i, cut) { // a text with some words rubbed out; a line that loses all its words closes up
    let at = 0; const out = [];
    for (const line of i.text.split('\n')) {
      let l = '', hit = false;
      for (let k = 0; k < line.length; k++) { const p = at + k; let b = 0; for (const [a, e] of cut) if (p >= a && p < e) b = e; if (b) hit = true; else l += line[k]; }
      at += line.length + 1; if (hit) l = l.replace(/ {2,}/g, ' ').trim(); if (l || !hit) out.push(l);
    }
    return out.join('\n').trim();
  }
  ruler(font, size) { const x = (this.pad = this.pad || document.createElement('canvas').getContext('2d')); x.font = size + 'px "' + font + '", Kalam, sans-serif'; return x; }
  wide(text, font, size) { const x = this.ruler(font, size); return Math.max(...text.split('\n').map((l) => x.measureText(l).width)) + size * 0.3; }
  lines(text, font, size, w) { const x = this.ruler(font, size), l = wrap(x, text, w); return { n: l.length, end: x.measureText(l[l.length - 1]).width, word: Math.max(...text.split(/\s+/).map((q) => x.measureText(q).width)) }; }
  inside(x, y) { // the room within the smallest shape around a point
    const hit = this.page.items.filter((i) => i.type === 'shape' && !isLine(i.shape) && !i.r && x > i.x && x < i.x + i.w && y > i.y && y < i.y + i.h).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (!hit) return null;
    const square = hit.shape === 'rect' || hit.shape === 'round', px = square ? hit.sw / 2 + 10 : hit.w * 0.16, py = square ? hit.sw / 2 + 3 : hit.h * 0.14, q = { x: hit.x + px, y: hit.y + py, w: hit.w - px * 2, h: hit.h - py * 2 };
    return q.w > 40 && q.h > 14 ? q : null;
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
    this.rubWords(a, b);
    if (g.size > before) { const full = this.page.strokes; this.page.strokes = full.filter((s) => !g.has(s)); this.redraw(); this.page.strokes = full; }
  }

  // ---- images, stickers and text
  setTool(t) { if (this.ink.length) { clearTimeout(this.pause); this.convert(); } if (t !== 'text') this.near = null;
    this.tool = t; this.stage.dataset.mode = t; if (t !== 'move') this.select(null);
    if (t === 'script') { const f = this.words(); this.styled = false; if (f) this.font = { font: f.font, size: f.want || f.size }; } if (this.page) this.caret(); }
  select(id) { this.sel = id; if (id && id !== this.flow && this.page.items.some((i) => i.id === id && i.type === 'text')) { this.flow = id; this.gap = ''; } // tapped words are where the pen carries on
    for (const [k, el] of this.els) el.classList.toggle('sel', k === id); this.on.select(this.page && this.page.items.find((i) => i.id === id)); }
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
    this.caret();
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
  hold(p) { // keeping a finger or pen on a picture lifts the object there
    this.unhold(); const i = [...this.page.items].reverse().find((q) => { const [a, b] = local(q, p.x, p.y); return a >= 0 && a <= q.w && b >= 0 && b <= q.h; }); if (!i || i.type !== 'image') return;
    const t = setTimeout(() => { this.held = null; if (this.drag && this.drag.undo) this.drag.undo(); this.drag = null; this.id = null; this.fingers.clear(); const [a, b] = local(i, p.x, p.y), c = i.crop || { x: 0, y: 0, w: 1, h: 1 }; this.on.hold(i, [c.x + a / i.w * c.w, c.y + b / i.h * c.h]); }, 520);
    this.held = { p, t };
  }
  unhold() { if (this.held) clearTimeout(this.held.t); this.held = null; }
  addCut(i, src, name, r) { // the lifted object, just beside where it was in the picture
    const c = i.crop || { x: 0, y: 0, w: 1, h: 1 }, W = i.w / c.w, H = i.h / c.h, a = i.r * Math.PI / 180, dx = (r.x - c.x - c.w / 2) * W, dy = (r.y - c.y - c.h / 2) * H, w = Math.max(40, r.w * W), h = w * r.ratio, id = uid();
    const cx = i.x + i.w / 2 + dx * Math.cos(a) - dy * Math.sin(a) + 26, cy = i.y + i.h / 2 + dx * Math.sin(a) + dy * Math.cos(a) + 26;
    this.sel = id; this.commit({ items: this.page.items.concat({ id, type: 'image', src, name, x: round(cx - w / 2), y: round(cy - h / 2), w: round(w), h: round(h), r: i.r }) }); this.on.tool('move'); this.select(id);
  }
  textAt(x, y) { return [...this.page.items].reverse().find((i) => { if (i.type !== 'text') return false; const [a, b] = local(i, x, y); return a > -6 && a < i.w + 6 && b > -4 && b < i.h + 4; }); }
  edit(id, p) { // the keyboard, with the cursor where the finger was
    const i = this.page.items.find((q) => q.id === id), t = this.els.get(id).querySelector('textarea'), k = p ? this.letterAt(i, ...local(i, p.x, p.y)) : i.text.length;
    this.flow = id; this.gap = ''; if (this.tool === 'move') this.select(id);
    t.focus({ preventScroll: true }); t.setSelectionRange(k, k);
  }
  letterAt(i, x, y) { // the gap between letters nearest to a point
    const c = this.ruler(i.font, i.size), want = Math.max(0, Math.floor(y / (i.size * 1.3))); let at = 0, row = 0, best = i.text.length;
    for (const para of i.text.split('\n')) {
      const ls = wrap(c, para, i.w);
      for (let n = 0; n < ls.length; n++) {
        if (row++ === want) { let k = 0, near = Math.abs(x), j = 0; for (const g of split(ls[n])) { j += g.length; const d = Math.abs(c.measureText(ls[n].slice(0, j)).width - x); if (d < near) { near = d; k = j; } } return at + (n < ls.length - 1 && k === ls[n].length ? ls[n].trimEnd().length : k); }
        at += ls[n].length;
      }
      at++;
    }
    return best;
  }
  above(line) { // keeps the line being typed above the keyboard; 0 when the keyboard has gone
    const a = document.activeElement, t = a && a.tagName === 'TEXTAREA' && a.closest('.item'), i = t && this.page.items.find((q) => q.id === t.dataset.id);
    if (!line || !i) { const l = this.lift; this.lift = null; if (l && l.to === this.view) this.setView(l.from); return; }
    const v = this.view, rows = this.lines(a.value.slice(0, a.selectionStart), i.font, i.size, i.w).n, end = this.stage.getBoundingClientRect().top + v.y + (i.y + Math.min(i.h, (rows + 2) * i.size * 1.3)) * v.z;
    if (end > line) { const from = this.lift && this.lift.to === v ? this.lift.from : v; this.setView({ ...v, y: v.y - (end - line) }); this.lift = { from, to: this.view }; }
  }
  joinLines(id) { const i = this.page.items.find((q) => q.id === id); if (i) { this.rewrite(new Map([[id, i.text.replace(/[ ]*(?<!\n)\n(?!\n)[ ]*/g, ' ')]])); this.on.select(this.sel ? this.page.items.find((q) => q.id === id) : null); } }
  wire(t, id) {
    const find = () => this.page.items.find((i) => i.id === id);
    let before = null;
    t.addEventListener('focus', () => { before = this.page.items; if (this.tool !== 'move') this.sel = null; t.parentNode.classList.add('editing'); if (this.mark) this.mark.hidden = true; this.on.select(find()); });
    t.addEventListener('input', () => {
      const i = find(); if (!i) return;
      const n = i.auto ? this.lay({ ...i, text: t.value }, true) : { ...i, text: t.value }; this.place(n); t.parentNode.style.height = '0px'; n.h = round(Math.max(n.size * 1.3, t.scrollHeight));
      this.page.items = this.page.items.map((q) => q === i ? n : q); this.place(n); this.on.change(); this.on.typing();
    });
    t.addEventListener('blur', () => {
      t.parentNode.classList.remove('editing');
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
    if (!i || i.type !== 'text') { if (this.tool === 'script' && !change.color) { this.styled = true; this.caret(); } return false; }
    if (change.color && !editing && !this.sel && this.tool === 'script') return false; // a new colour is for the next words
    const n = { ...i, ...change }; if (change.size) delete n.want;
    if (i.auto) { // the box follows its words, up to the edge of the shape or page
      const q = this.inside(i.x + 4, i.y + i.h / 2), b = this.box(), end = q ? q.x + q.w : b ? b.x + b.w - 24 : i.x + 900; n.w = round(Math.max(n.size, Math.min(this.wide(n.text, n.font, n.size), Math.max(60, end - i.x))));
    }
    const items = this.page.items.map((q) => q === i ? n : q), t = this.els.get(id).querySelector('textarea');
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
