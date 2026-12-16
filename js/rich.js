// Rich text, kept simple: a text box holds plain words (text), styles for stretches of them (runs: [length, style])
// and a side for each line it was given (al: one letter a paragraph, l c r). The page, the PDF and the eraser all use layout().
// A style may hold: b i u s (bold, italic, underline, struck), c colour, h highlight, f font, z size compared with the box.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), KEYS = ['b', 'i', 'u', 's', 'c', 'h', 'f', 'z'];
const tidy = (s) => { const o = {}; for (const k of KEYS) if (s[k] !== undefined && s[k] !== null && s[k] !== false && !(k === 'z' && Math.abs(s[k] - 1) < 0.001)) o[k] = s[k]; return o; };

// ---- as a list of letters, which makes every change easy
export function chars(i) {
  const out = []; let r = 0, left = i.runs && i.runs[0] ? i.runs[0][0] : Infinity, p = 0; const al = i.al || '';
  for (let k = 0; k < i.text.length; k++) {
    while (left <= 0) { r++; left = i.runs[r] ? i.runs[r][0] : Infinity; } left--;
    const t = i.text[k]; out.push({ t, s: (i.runs && i.runs[r] && i.runs[r][1]) || {}, ...(t === '\n' ? { p: al[p++] || 'l' } : {}) });
  }
  out.last = al[p] || 'l'; return out;
}
export function pack(list, last = list.last || 'l') {
  const runs = []; let text = '', al = '', key = null;
  for (const q of list) { text += q.t; if (q.t === '\n') al += q.p || 'l'; const s = tidy(q.s), k = JSON.stringify(s); if (k === key) runs[runs.length - 1][0]++; else { runs.push([1, s]); key = k; } }
  al += last; return { text, runs: runs.some((r) => Object.keys(r[1]).length) ? runs : undefined, al: /[cr]/.test(al) ? al : undefined };
}
export const add = (i, text, style, glue = '') => { const l = chars(i), prev = l.length ? l[l.length - 1].s : {}, last = l.last, out = l.concat([...glue].flatMap((t) => [...Array(t.length)].map((_, k) => ({ t: t[k], s: prev, p: last }))), text.split('').map((t) => ({ t, s: style || prev, p: last }))); return pack(out, last); };
export const drop = (i, gone) => { const l = chars(i), out = l.filter((_, k) => !gone(k)); return pack(out, l.last); };
export const paint = (i, a, b, change) => { const l = chars(i); for (let k = a; k < b; k++) l[k] = { ...l[k], s: { ...l[k].s, ...change } }; return pack(l, l.last); };
export function side(i, a, b, v) { const al = i.text.split('\n').map((_, k) => (i.al || '')[k] || 'l'); let at = 0; i.text.split('\n').forEach((p, k) => { if (at <= b && at + p.length >= a) al[k] = v; at += p.length + 1; }); const s = al.join(''); return /[cr]/.test(s) ? s : undefined; }
export function style(i, a, b) { // what a stretch has in common; a lone cursor looks at the letter before it
  const l = chars(i), list = a < b ? l.slice(a, b).filter((q) => q.t !== '\n') : l.slice(Math.max(0, a - 1), Math.max(1, a)), o = {}, use = list.length ? list : [{ s: {} }];
  for (const k of KEYS) { const v = use[0].s[k]; if (use.every((q) => q.s[k] === v)) o[k] = v; else o.mixed = { ...o.mixed, [k]: true }; } return o;
}

// ---- measuring
const BOLD = 0.05; // bold is the same letter drawn a little thicker, since most handwriting fonts have no bold of their own
const metrics = new Map(), fams = (f) => '"' + f + '", Kalam, sans-serif';
export const fontOf = (i, s, size) => (s.i ? 'italic ' : '') + size * (s.z || 1) + 'px ' + fams(s.f || i.font);
function tall(x, i, s) {
  const k = (s.f || i.font) + (s.i ? 'i' : ''); if (metrics.has(k)) return metrics.get(k);
  const f = (s.i ? 'italic ' : '') + '100px ' + fams(s.f || i.font); x.font = f; const m = x.measureText('Hg'), v = [(m.fontBoundingBoxAscent || 90) / 100, (m.fontBoundingBoxDescent || 30) / 100];
  if (document.fonts.check(f)) metrics.set(k, v); return v;
}
export function layout(x, i, width = i.w, size = i.size) {
  const text = i.text, segs = []; let at = 0; for (const [n, s] of i.runs || []) { if (at >= text.length) break; segs.push({ a: at, b: Math.min(text.length, at + n), s }); at += n; } if (at < text.length || !segs.length) segs.push({ a: at, b: text.length, s: {} });
  const plain = segs.length === 1, lines = [], al = i.al || ''; if (plain) x.font = fontOf(i, segs[0].s, size);
  const measure = (a, b) => { if (a >= b) return 0; if (plain) { return x.measureText(text.slice(a, b)).width; } let w = 0; for (const g of segs) { const p = Math.max(a, g.a), q = Math.min(b, g.b); if (p < q) { x.font = fontOf(i, g.s, size); w += x.measureText(text.slice(p, q)).width; } } return w; };
  const trim = (a, b) => { while (b > a && text[b - 1] === ' ') b--; return b; };
  const box = (s) => { const [A, D] = tall(x, i, s), z = size * (s.z || 1), up = (z * 1.3 - z * (A + D)) / 2 + z * A; return [up, z * 1.3 - up]; };
  let y = 0, p = 0, start = 0, word = 0, wide = 0;
  const push = (a, b) => {
    let [up, down] = box({}); if (i.runs) for (const g of segs) if (g.b > a && g.a < Math.max(b, a + 1) + (text[b] === '\n' ? 1 : 0)) { const q = box(g.s); up = Math.max(up, q[0]); down = Math.max(down, q[1]); } if (plain) x.font = fontOf(i, segs[0].s, size);
    const w = measure(a, trim(a, b)), free = Number.isFinite(width) ? Math.max(0, width - w) : 0, s = al[p] || 'l';
    lines.push({ a, b, p, w, x: s === 'c' ? free / 2 : s === 'r' ? free : 0, y, h: up + down, base: y + up }); y += up + down; wide = Math.max(wide, measure(a, b));
  };
  for (const para of text.split('\n')) {
    let ls = start, s = start; const end = start + para.length;
    for (const t of para.split(/(?<= )/)) {
      let e = s + t.length; const m = measure(s, trim(s, e)); word = Math.max(word, m);
      if (ls < s && measure(ls, trim(ls, e)) > width) { push(ls, s); ls = s; }
      while (e - s > 1 && ls === s && measure(s, trim(s, e)) > width) { let n = e; while (n > s + 1 && measure(s, n) > width) n--; push(s, n); ls = s = n; }
      s = e;
    }
    push(ls, end); start = end + 1; p++;
  }
  return { lines, h: y, w: wide, word, measure, segs, box };
}
export function drawText(x, i) {
  const L = layout(x, i); x.textBaseline = 'alphabetic';
  for (const l of L.lines) for (const g of L.segs) {
    const a = Math.max(l.a, g.a), b = Math.min(l.b, g.b); if (a >= b) continue; const px = l.x + L.measure(l.a, a), w = L.measure(a, b), z = i.size * (g.s.z || 1), [A, D] = tall(x, i, g.s);
    if (g.s.h) { x.fillStyle = g.s.h; x.fillRect(px, l.base - A * z, w, (A + D) * z); }
    x.fillStyle = g.s.c || i.color; x.font = fontOf(i, g.s, i.size); x.fillText(i.text.slice(a, b), px, l.base); if (g.s.b) { x.strokeStyle = x.fillStyle; x.lineWidth = z * BOLD; x.lineJoin = 'round'; x.strokeText(i.text.slice(a, b), px, l.base); }
    if (g.s.u) x.fillRect(px, l.base + z * 0.09, w, Math.max(0.8, z * 0.055)); if (g.s.s) x.fillRect(px, l.base - z * 0.27, w, Math.max(0.8, z * 0.055));
  }
}

// ---- on the page: one block a line, one span a style
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])), attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const css = (s) => (s.b ? '-webkit-text-stroke:' + BOLD + 'em;' : '') + (s.i ? 'font-style:italic;' : '') + (s.u || s.s ? 'text-decoration:' + (s.u ? 'underline ' : '') + (s.s ? 'line-through' : '') + ';text-decoration-thickness:.055em;text-underline-offset:.09em;text-decoration-skip-ink:none;' : '') + (s.c ? 'color:' + s.c + ';' : '') + (s.h ? 'background:' + s.h + ';' : '') + (s.z ? 'font-size:' + s.z + 'em;' : '') + (s.f ? 'font-family:' + fams(s.f) + ';' : '');
const span = (t, s) => Object.keys(s).length ? `<span data-st="${attr(JSON.stringify(s))}" style="${attr(css(s))}">${t}</span>` : t;
export function show(el, i) {
  const l = chars(i), paras = [[]]; for (const q of l) if (q.t === '\n') paras.push([]); else paras[paras.length - 1].push(q);
  const html = paras.map((p, n) => { let h = '', k = 0; while (k < p.length) { let j = k; while (j < p.length && same(p[j].s, p[k].s)) j++; h += span(esc(p.slice(k, j).map((q) => q.t).join('')), tidy(p[k].s)); k = j; } const a = (i.al || '')[n] || 'l'; return `<div class="p" data-al="${a}"${a === 'l' ? '' : ` style="text-align:${a === 'c' ? 'center' : 'right'}"`}>${h || '<br>'}</div>`; }).join('');
  if (el.kept !== html || el.innerHTML !== html) { el.innerHTML = html; el.kept = html; }
}
const ZW = /​/g, BLOCK = /^(DIV|P|LI|UL|OL|H\d|BLOCKQUOTE|SECTION|ARTICLE)$/;
export function read(el) { // what the box says now, however the keyboard changed it
  const paras = []; let cur = null; const open = (al) => { cur = { al: al || 'l', l: [] }; paras.push(cur); };
  const inline = (n, s) => {
    if (n.nodeType === 3) { if (!cur) open(); n.data.replace(ZW, '').replace(/ /g, ' ').split('\n').forEach((t, k) => { if (k) open(cur.al); for (let j = 0; j < t.length; j++) cur.l.push({ t: t[j], s }); }); return; }
    if (n.nodeType !== 1) return;
    if (n.tagName === 'BR') { if (!cur) return open(); let q = n, more = false; while (q && q !== el && !BLOCK.test(q.tagName || '')) { if (q.nextSibling && (q.nextSibling.textContent || q.nextSibling.nodeName === 'BR')) { more = true; break; } q = q.parentNode; } if (more) open(cur.al); return; }
    if (BLOCK.test(n.tagName)) return block(n, s);
    let t = s; if (n.dataset && n.dataset.st) try { t = JSON.parse(n.dataset.st); } catch (e) { /* not ours */ } for (const c of n.childNodes) inline(c, t);
  };
  const block = (n, s) => { const inner = [...n.childNodes].some((c) => BLOCK.test(c.tagName || '')); if (!inner) open(n.dataset.al || (cur && cur.al)); for (const c of n.childNodes) inline(c, s); if (!inner) cur.shut = true; };
  for (const n of el.childNodes) { if (cur && cur.shut && !BLOCK.test(n.tagName || '')) open(cur.al); inline(n, {}); }
  if (!paras.length) open(); const out = []; paras.forEach((p, k) => { out.push(...p.l); if (k < paras.length - 1) out.push({ t: '\n', s: p.l.length ? p.l[p.l.length - 1].s : {}, p: p.al }); });
  return pack(out, paras[paras.length - 1].al);
}
const place = (el, node, off) => { const r = document.createRange(), d = document.createElement('div'); r.setStart(el, 0); r.setEnd(node, off); d.append(r.cloneContents()); return d.childNodes.length ? read(d).text.length : 0; };
export function getSel(el) { const s = getSelection(); if (!s.rangeCount || !el.contains(s.anchorNode)) return null; const r = s.getRangeAt(0); return [place(el, r.startContainer, r.startOffset), place(el, r.endContainer, r.endOffset)]; }
function spot(el, k) {
  for (const p of el.children) { const n = p.textContent.replace(ZW, '').length; if (k > n) { k -= n + 1; continue; } const w = document.createTreeWalker(p, 4); let t; while ((t = w.nextNode())) { if (k <= t.data.length) return [t, k]; k -= t.data.length; } return [p, 0]; }
  return [el, el.childNodes.length];
}
export function setSel(el, a, b = a) { const r = document.createRange(), s = getSelection(); r.setStart(...spot(el, a)); r.setEnd(...spot(el, b)); s.removeAllRanges(); s.addRange(r); }
export function nextStyle(el, s) { // a style for the letters about to be typed
  const g = getSelection(), r = g.getRangeAt(0), n = document.createElement('span'); n.dataset.st = JSON.stringify(tidy(s)); n.style.cssText = css(s); n.textContent = '​';
  let host = r.startContainer.nodeType === 3 ? r.startContainer.parentNode : r.startContainer; host = host.closest && host.closest('[data-st]');
  if (host && el.contains(host)) { const rest = document.createRange(); rest.setStart(r.startContainer, r.startOffset); rest.setEndAfter(host); const tail = rest.extractContents(); host.after(n); if (tail.textContent) n.after(tail); if (!host.textContent) host.remove(); } else r.insertNode(n);
  for (const b of el.querySelectorAll('.p > br')) if (b.parentNode.textContent) b.remove(); g.collapse(n.firstChild, 1);
}
export const caretStyle = (el) => { const g = getSelection(); let n = g.rangeCount && g.anchorNode; if (n && n.nodeType === 3) n = n.parentNode; n = n && n.closest && n.closest('[data-st]'); if (!n || !el.contains(n)) return {}; try { return JSON.parse(n.dataset.st); } catch (e) { return {}; } };
