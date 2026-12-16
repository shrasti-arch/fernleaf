import * as db from './db.js';
import { THICK, EDGE, INKS, NEON, SIZES, PAPERS, STICKERS, STICKER_SETS, COVER_STICKERS, FONTS, POINTS, COVERS, KINDS } from './data.js';
import { Editor, srcOf } from './editor.js';
import * as sound from './sound.js';
import * as type from './fonts.js';
import { read, LANGS } from './read.js';
import { Wheel } from './wheel.js';
import * as drive from './sync.js';
import { SHAPES, isLine, path as shapePath, dash } from './shapes.js';
import { crop } from './crop.js';
import { cutout, getReady } from './cutout.js';

const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const touch = matchMedia('(pointer: coarse)').matches;
const svg = (d, n = 20) => `<svg viewBox="0 0 ${n} ${n}" aria-hidden="true">${d}</svg>`;
const I = {
  back: '<path d="M12.5 4L6.5 10l6 6"/>', undo: '<path d="M7 4L3 8l4 4M3.5 8H12a5 5 0 0 1 0 10h-2"/>', redo: '<path d="M13 4l4 4-4 4M16.5 8H8a5 5 0 0 0 0 10h2"/>',
  page: '<path d="M5 2.5h7l3.5 3.5v11.500H5zM12 2.5V6h3.5"/>', down: '<path d="M6 8l4 4 4-4"/>', plus: '<path d="M10 4v12M4 10h12"/>', more: '<path d="M4.5 10h.01M10 10h.01M15.5 10h.01" stroke-width="3"/>',
  loud: '<path d="M3 8v4h3l4 3.500v-11L6 8zM13 7.500a4 4 0 0 1 0 5M15.5 5a7.5 7.5 0 0 1 0 10"/>', mute: '<path d="M3 8v4h3l4 3.500v-11L6 8zM13.5 8l4 4M17.5 8l-4 4"/>',
  pdf: '<path d="M10 3v10M6 9.500l4 4 4-4M4 17h12"/>', side: '<path d="M7 6L3 10l4 4M13 6l4 4-4 4M3.5 10h13"/>', prev: '<path d="M12 5l-5 5 5 5"/>', next: '<path d="M8 5l5 5-5 5"/>', x: '<path d="M5 5l10 10M15 5L5 15"/>',
  find: '<circle cx="9" cy="9" r="5.5"/><path d="M13.5 13.500L17 17"/>', gear: '<path d="M3 6h8M15 6h2M3 14h2M9 14h8"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="14" r="2"/>', bin: '<path d="M4 6h12M8 6V4h4v2M6 6l.7 11h6.600L14 6"/>',
};
const TOOLS = [['move', 'Move and select', '<path d="M6 4l5.5 16 2.7-6.3L20.5 11z"/>'],
  ['pen', 'Fountain pen', '<path d="M5 21l2-8 8-8 6 6-8 8z"/><path d="M5 21l7-7"/><circle cx="13" cy="13" r="1.6"/><path class="tint" d="M3.5 24h9v1.500h-9z"/>'],
  ['pencil', 'Pencil', '<path d="M5 21l1.5-5.5L17.5 4.5l4 4L10.5 19.5z"/><path d="M15 7l4 4"/><path class="tint" d="M5 21l.8-3 2.2 2.2z"/>'],
  ['round', 'Round marker', '<path d="M9 13h8v11H9zM9.8 13l1-4h4.4l1 4"/><path class="tint" d="M11 9V6a2 2 0 0 1 4 0v3z"/><path d="M9 17h8"/>'],
  ['marker', 'Broad marker', '<path d="M9 12h8v12H9zM10 12l1-4h4l1 4"/><path class="tint" d="M11.5 8V4.500l3-1.5v5z"/><path d="M9 16h8"/>'],
  ['highlighter', 'Highlighter', '<path d="M8 14l7-9 6 5-7 9zM8 14l-1 4 2 2 5-1"/><path class="tint" opacity=".6" d="M3 22.5h15V25H3z"/>'],
  ['brush', 'Brush', '<path d="M22 4L12 14l2 2L24 6z"/><path class="tint" d="M12 14c-4-1-5 2-5.5 4.5C6 21 4 21.5 3 21.5c3 2 10.5 1.5 11-5.5z"/>'],
  ['script', 'Handwriting to text', '<path d="M3 20L8 7l5 13M4.8 16h6.4"/><path d="M15 22l1.2-4.2 5.6-5.6 2.8 2.8-5.6 5.6z"/><path class="tint" d="M3 23.5h9V25H3z"/>'],
  ['eraser', 'Eraser', '<path d="M4 16L14.5 5.5l7 7L12 22H8.500z"/><path d="M9 11l7 7M8.5 22H22"/>'],
  ['text', 'Text', '<path d="M5 8V5h16v3M13 5v16M10 21h6"/>'],
  ['shape', 'Shapes', '<rect x="3.5" y="3.5" width="12" height="12" rx="1.5"/><circle cx="16.5" cy="16.5" r="6"/>'],
  ['image', 'Add a picture', '<rect x="3.5" y="5" width="19" height="16" rx="3"/><path d="M4 18l5.5-5.5 4.5 4.5 3-3 5 4.5"/><circle cx="16.5" cy="10" r="1.7"/>'],
  ['stickers', 'Stickers', '<path d="M14 22.5H7.500a4 4 0 0 1-4-4v-11a4 4 0 0 1 4-4h11a4 4 0 0 1 4 4V14z"/><path d="M14 22.5V18a4 4 0 0 1 4-4h4.5"/>']];

let books = [], book = null, pages = [], index = 0, filter = 'all', query = '', words = new Map(), dirty = new Set(), timer, open = '';

// ---- small helpers
let toastTimer;
function toast(text, label, act) {
  const t = $('#toast'); t.innerHTML = '<span>' + esc(text) + '</span>' + (label ? '<button>' + esc(label) + '</button>' : ''); t.hidden = false;
  if (label) $('button', t).onclick = () => { t.hidden = true; act(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, label ? 7000 : 3500);
}
const busy = (text) => { $('#busy').hidden = !text; if (text) $('#busy p').textContent = text; };
async function guard(fn) { try { await fn(); } catch (e) { console.error(e); toast(e && /quota/i.test(e.name + e.message) ? 'This device is out of space. Free some up, then try again.' : (e && e.message) || 'Something went wrong. Please try again.'); } finally { busy(''); } }
function pick(accept, multiple) { return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple; i.style.display = 'none'; document.body.append(i); i.onchange = () => { ok([...i.files]); i.remove(); }; i.addEventListener('cancel', () => { ok([]); i.remove(); }); i.click(); }); }
async function give(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('Saved to your downloads');
}
const fileName = (s) => (s.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Fernleaf').slice(0, 80);
const when = (t) => { const d = new Date(t), n = new Date(), days = Math.round((new Date(n.toDateString()) - new Date(d.toDateString())) / 864e5); return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(d.getFullYear() === n.getFullYear() ? {} : { year: 'numeric' }) }); };
const sticker = (k) => 'stickers/' + k + '.svg';

// ---- saving
function changed() { const p = pages[index]; if (!p) return; dirty.add(p); clearTimeout(timer); timer = setTimeout(flush, 500); $('#undo').disabled = !ed.past.length; $('#redo').disabled = !ed.future.length; }
async function flush() {
  clearTimeout(timer);
  if (!dirty.size || !book) return;
  const list = [...dirty], b = book; dirty.clear();
  try { for (const p of list) { p.updated = Date.now(); await db.put('pages', p); } b.updated = Date.now(); await db.put('notebooks', b); soon(); }
  catch (e) { list.forEach((p) => dirty.add(p)); toast('Could not save. Check that this device has free space.'); }
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

// ---- sync with Google Drive
const CLOUD = '<path d="M6 16a4 4 0 0 1-.5-8A5 5 0 0 1 15 7.5 4.300 4.300 0 0 1 14.500 16"/>'.replace('4.300 4.300', '4.3 4.3').replace('14.500', '14.5');
let state = '', soonTimer;
function cloud(s) {
  state = s; const b = $('#cloud'), text = { off: 'Sync with Google Drive', busy: 'Syncing', done: 'Synced', tap: 'Tap to sync', wait: 'Waiting for internet', bad: 'Sync stopped, tap to try again' }[s];
  b.hidden = !drive.ready(); b.dataset.state = s; b.title = text; b.setAttribute('aria-label', text);
  b.innerHTML = svg({ off: CLOUD + '<path d="M10 17v-6M7.5 13.500L10 11l2.500 2.500"/>', busy: '<path d="M16 6.500A7 7 0 0 0 3.500 8M4 13.500A7 7 0 0 0 16.500 12M16.500 3v4h-4M3.500 17v-4h4"/>', done: CLOUD + '<path d="M7.500 13.500l2.200 2.200 4-4.200"/>', tap: CLOUD + '<path d="M10 11v3M10 16.800v.01"/>', wait: CLOUD, bad: CLOUD + '<path d="M10 11v3M10 16.800v.01"/>' }[s].replace(/(\d)\.(\d)00\b/g, '$1.$2')) + (s === 'tap' || s === 'bad' ? '<span>' + (s === 'tap' ? 'Tap to sync' : 'Try again') + '</span>' : '');
}
const soon = (ms = 4000) => { clearTimeout(soonTimer); if (drive.linked()) soonTimer = setTimeout(syncNow, ms); };
const hooks = {
  busy: (nb, id) => !!(book && nb === book.id && (ed.busy() || (id ? [...dirty].some((p) => p.id === id) : dirty.size))),
  got(k, r) {
    if (!book) return;
    if (k === 'n' && r.id === book.id) { const at = book.at; Object.assign(book, r); book.at = at; }
    if (k === 'p' && r.nb === book.id) { const i = pages.findIndex((p) => p.id === r.id); if (i >= 0) { pages[i] = r; if (i === index) ed.swap(r); } }
  },
  purge: async (b) => { if (book && book.id === b.id) { book = null; location.hash = ''; } await clearPages(b); },
  progress() {},
};
async function syncNow() {
  if (!drive.linked()) return cloud('off');
  if (!navigator.onLine) return cloud('wait');
  if (!drive.token()) { cloud('tap'); return; }
  await flush(); cloud('busy');
  try {
    const r = await drive.sync(hooks); cloud('done');
    if (r.changed.size) { if (book && r.changed.has(book.id)) await reopen(); if (!book) await shelf(); if (r.changed.has('fonts')) await type.start(); if (open === 'stickers') await tray(); }
    if (r.both) toast('A page was changed on two devices. Both versions are kept, one after the other.');
    if (r.again) soon(500);
  } catch (e) {
    console.error(e); if (e.auth) return cloud('tap');
    if (!navigator.onLine || e.name === 'TypeError') cloud('wait'); else { cloud('bad'); toast(e.message); }
  }
}
// the open notebook changed on another device: take in its pages without moving what is on screen
async function reopen() {
  if (dirty.size || ed.busy()) return soon(3000);
  const b = await db.get('notebooks', book.id); if (!b || b.deleted) { location.hash = ''; return; }
  const here = pages[index], got = new Map((await db.pagesOf(b.id)).map((p) => [p.id, p])), at = book.at; Object.assign(book, b); book.at = at;
  const list = b.pages.map((x) => (here && x === here.id && !here.deleted ? here : got.get(x))).filter((p) => p && !p.deleted); if (!list.length) return;
  pages = list; const i = pages.indexOf(here); $('#title').textContent = book.name; if (i < 0) return turn(Math.min(index, pages.length - 1)); index = i; counts();
}
async function clearPages(b) { for (const p of await db.pagesOf(b.id)) { for (const id of [p.bg, p.pdf && p.pdf.id]) if (id) await db.del('blobs', id); await db.del('pages', p.id); } }
function cloudTap() { if (!drive.linked()) return settings(); if (!navigator.onLine) return toast('You are offline. Fernleaf will sync when you are back online.'); if (!drive.token()) return drive.signIn(); if (state === 'busy') return toast('Syncing now'); syncNow(); toast(drive.last() ? 'Syncing. Last done ' + clock(drive.last()) : 'Syncing now'); }
const clock = (t) => when(t).toLowerCase() + ' at ' + new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
async function begin() {
  const r = drive.landed(), first = r === 'ok' && !drive.last(); cloud(drive.linked() ? 'busy' : 'off');
  if (r === 'again') drive.askNext(); if (r === 'no') toast('Google sign-in was not finished, so nothing was linked.'); if (first) toast('Google Drive is linked. Your notebooks are syncing.');
  await type.start().catch(() => {}); await guard(route);
  if (drive.linked()) { if (r !== 'again' && await drive.renew()) return; syncNow(); }
  setInterval(() => { if (!document.hidden && drive.linked() && drive.token()) syncNow(); }, 45000);
  addEventListener('online', () => soon(500)); document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(600); });
}

// ---- shelf
const cover = (b, extra = '') => `<span class="cover" style="background:${b.cover}">${b.sticker ? `<img src="${sticker(b.sticker)}" alt="">` : ''}${extra}</span>`;
async function shelf() {
  books = (await db.all('notebooks')).sort((a, b) => b.updated - a.updated);
  const live = books.filter((b) => !b.deleted), q = query.trim().toLowerCase();
  if (q) { words = new Map(); for (const p of await db.all('pages')) if (!p.deleted) words.set(p.nb, (words.get(p.nb) || '') + ' ' + p.items.filter((i) => i.type === 'text').map((i) => i.text).join(' ').toLowerCase()); }
  const list = live.filter((b) => (filter === 'all' || b.kind === filter) && (!q || b.name.toLowerCase().includes(q) || (words.get(b.id) || '').includes(q)));
  $('#chips').innerHTML = [['all', '', 'All'], ...KINDS].map((k) => `<button class="chip" data-kind="${k[0]}" aria-pressed="${filter === k[0]}">${k[2]}</button>`).join('');
  $('#books').innerHTML = (q ? '' : `<button class="book new" id="new"><span class="cover">${svg(I.plus)}<span>New notebook</span></span></button>`)
    + list.map((b) => `<div class="book"><a href="#${b.id}" aria-label="Open ${esc(b.name)}">${cover(b)}</a><span class="line"><span class="name"><strong>${esc(b.name)}</strong><span>${when(b.updated)}${b.local ? ' · This device only' : ''}</span></span><button class="icon flat" data-menu="${b.id}" aria-label="Options for ${esc(b.name)}">${svg(I.more)}</button></span></div>`).join('');
  $('#empty').hidden = !!list.length || (!q && filter === 'all' && live.length > 0);
  $('#empty').innerHTML = q ? '<h2>Nothing found</h2><p>Search looks at notebook names and typed text.</p>' : live.length ? '<h2>Nothing here yet</h2><p>Notebooks of this kind will show up here.</p>' : '<h2>Your shelf is ready</h2><p>Make a notebook to start writing, or import a PDF to mark it up.</p>';
}
async function removeBook(id) {
  const b = books.find((x) => x.id === id); b.deleted = b.updated = Date.now(); await db.put('notebooks', b); await shelf(); soon();
  toast('“' + b.name + '” moved to Recently deleted', 'Undo', async () => { delete b.deleted; b.updated = Date.now(); await db.put('notebooks', b); shelf(); });
}
async function purge(b) {
  await clearPages(b);
  await db.put('notebooks', { id: b.id, name: '', purged: true, deleted: b.deleted || Date.now(), updated: Date.now() }); soon();
}

// ---- new or edited notebook
let draft;
function bookForm(b) {
  draft = b ? { ...b } : { name: '', kind: 'journal', cover: COVERS[0][1], sticker: 'butterfly', paper: 'Dotted', size: 'Infinite', landscape: false };
  const d = $('#form'), opt = (name, list, cls = '') => `<div class="opts ${cls}" data-set="${name}">${list}</div>`;
  const btn = (v, label, inner) => `<button type="button" data-v="${esc(v)}" ${label ? `aria-label="${esc(label)}"` : ''}>${inner}</button>`;
  d.innerHTML = `<div class="preview"><div class="leaf"></div><div class="big"></div></div><form method="dialog"><h2>${b ? 'Edit notebook' : 'New notebook'}</h2>
  <label class="field">Name<input id="bname" type="text" maxlength="60" value="${esc(draft.name)}" placeholder="Morning pages" autocomplete="off"></label>
  <div class="field">Kind${opt('kind', KINDS.map((k) => btn(k[0], '', k[1])).join(''))}</div>
  ${b && b.size === 'PDF' ? '' : `<div class="field">Paper${opt('paper', PAPERS.map((p) => btn(p, '', `<span class="swatch ${p}"></span>${p}`)).join(''), 'papers')}</div>
  <div class="field">Page size${opt('size', Object.keys(SIZES).map((s) => btn(s, '', s)).join(''))}</div>`}
  <div class="field">Cover${opt('cover', COVERS.map((c) => btn(c[1], c[0], `<span style="background:${c[1]}"></span>`)).join(''), 'covers')}</div>
  <div class="field">Cover sticker${opt('sticker', btn('', 'No sticker', svg(I.x)) + STICKERS.filter((s) => COVER_STICKERS.includes(s[0])).map((s) => btn(s[0], s[1], `<img src="${sticker(s[0])}" alt="">`)).join(''), 'pics')}</div>
  ${drive.ready() ? `<div class="row"><span><strong>Keep on this device only</strong><small>${b && !b.local && drive.linked() ? 'Turning this on takes it out of Google Drive and off your other devices.' : 'It will not be saved to Google Drive.'}</small></span><button type="button" class="switch" role="switch" aria-checked="${!!draft.local}" aria-label="Keep on this device only" id="blocal"></button></div>` : ''}
  <div class="foot"><button type="button" class="ghost" id="bcancel">Cancel</button><button class="solid" id="bsave">${b ? 'Save' : 'Create notebook'}</button></div></form>`;
  const show = () => {
    $$('[data-set]', d).forEach((g) => $$('button', g).forEach((x) => x.setAttribute('aria-pressed', String(draft[g.dataset.set]) === x.dataset.v)));
    $('.big', d).innerHTML = cover(draft, `<em>${esc($('#bname').value || $('#bname').placeholder)}</em>`); $('.leaf', d).className = 'leaf ' + draft.paper;
  };
  d.onclick = (e) => { const x = e.target.closest('[data-set] button'); if (x) { draft[x.parentNode.dataset.set] = x.dataset.v; show(); } };
  if ($('#blocal')) $('#blocal').onclick = (e) => { draft.local = !draft.local; e.currentTarget.setAttribute('aria-checked', draft.local); };
  $('#bname').oninput = show; $('#bcancel').onclick = () => d.close();
  $('form', d).onsubmit = (e) => {
    e.preventDefault(); draft.name = $('#bname').value.trim() || 'Untitled'; d.close();
    guard(async () => {
      const n = Date.now();
      if (b) { await db.put('notebooks', { ...draft, updated: n }); soon(500); return shelf(); }
      const nb = { ...draft, id: db.uid(), created: n, updated: n }, p = blank(nb); nb.pages = [p.id];
      await db.put('pages', p); await db.put('notebooks', nb); location.hash = nb.id;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    });
  };
  show(); d.showModal(); if (!touch && !b) $('#bname').focus();
}
const blank = (nb, like) => ({ id: db.uid(), nb: nb.id, strokes: [], items: [], size: like ? like.size : nb.size, landscape: like ? like.landscape : !!nb.landscape, paper: like ? like.paper : nb.paper, updated: Date.now() });

async function importDocs() {
  const files = await pick('application/pdf,.pdf', true);
  for (const f of files) await guard(async () => {
    const n = Date.now(), nb = { id: db.uid(), name: f.name.replace(/\.[^.]+$/, '').slice(0, 60), kind: 'document', cover: COVERS[2][1], sticker: 'label', paper: 'Plain', size: 'PDF', created: n, updated: n };
    busy('Opening ' + f.name);
    let list;
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) list = await (await import('./pdf.js')).importPdf(f, nb.id, busy);
    else if (f.type.startsWith('image/')) { const s = await (await import('./pdf.js')).shrink(f, 2600), k = 794 / Math.min(s.w, s.h) > 1 ? 1 : 794 / Math.min(s.w, s.h); list = [{ ...blank(nb), size: 'PDF', box: { w: Math.round(s.w * k), h: Math.round(s.h * k) }, bg: await db.putBlob(await plainImage(s.blob)) }]; }
    else throw new Error('Fernleaf opens PDFs and pictures. For Word files, choose Save as PDF in Word first.');
    for (const p of list) await db.put('pages', p);
    nb.pages = list.map((p) => p.id); await db.put('notebooks', nb);
    if (files.length === 1) location.hash = nb.id; else await shelf();
  });
}
// page backgrounds are kept as JPEG or PNG, the two kinds a PDF can hold
async function plainImage(b) { if (/jpeg|png/.test(b.type)) return b; const u = URL.createObjectURL(b), i = new Image(); await new Promise((ok, no) => { i.onload = ok; i.onerror = no; i.src = u; }); const c = document.createElement('canvas'); c.width = i.naturalWidth || 800; c.height = i.naturalHeight || 800; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return new Promise((ok) => c.toBlob(ok, 'image/png')); }

// ---- settings, backup and restore
const b64 = (buf) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.readAsDataURL(new Blob([buf])); });
async function backup() {
  busy('Packing your notebooks'); await flush();
  const parts = ['{"app":"fernleaf","v":1,"made":' + Date.now()];
  for (const s of ['notebooks', 'pages', 'stickers']) parts.push(',"' + s + '":' + JSON.stringify(await db.all(s)));
  const extra = []; for (const f of await db.all('fonts')) extra.push({ ...f, faces: await Promise.all(f.faces.map(async (x) => ({ range: x.range, data: await b64(x.data) }))) });
  parts.push(',"fonts":' + JSON.stringify(extra) + ',"blobs":['); let first = true;
  for (const b of await db.all('blobs')) { parts.push((first ? '' : ',') + JSON.stringify({ id: b.id, type: b.type, updated: b.updated, data: await b64(b.data) })); first = false; }
  parts.push(']}'); busy('');
  const d = new Date(), name = 'Fernleaf backup ' + [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') + '.json';
  await give(new Blob(parts, { type: 'application/json' }), name); localStorage.setItem('backup', Date.now());
}
async function restore() {
  const [f] = await pick('.json,application/json'); if (!f) return;
  busy('Bringing your notebooks back');
  let d; try { d = JSON.parse(await f.text()); } catch (e) { d = {}; }
  if (d.app !== 'fernleaf') throw new Error('That file is not a Fernleaf backup.');
  const raw = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)).buffer;
  for (const b of d.blobs) if (!(await db.get('blobs', b.id))) await db.put('blobs', { ...b, data: raw(b.data) });
  for (const f of d.fonts || []) await db.put('fonts', { ...f, faces: f.faces.map((x) => ({ range: x.range, data: raw(x.data) })) });
  await type.start();
  for (const s of ['notebooks', 'pages', 'stickers']) for (const r of d[s]) { const mine = await db.get(s, r.id); if (!mine || (mine.updated || 0) < (r.updated || 0)) await db.put(s, r); }
  await shelf(); toast('Your notebooks are back');
}
async function settings() {
  const d = $('#settings'), last = +localStorage.getItem('backup'), bin = books.filter((b) => b.deleted && !b.purged), fing = localStorage.getItem('finger') === 'draw';
  d.innerHTML = `<form method="dialog"><h2>Settings</h2>
  ${drive.ready() ? `<div class="row"><span><strong>Google Drive sync</strong><small>${drive.linked() ? 'Linked to ' + esc(drive.account() || 'your Google account') + (drive.last() ? '. Last synced ' + clock(drive.last()) : '') : 'Keeps your notebooks the same on your tablet, phone and laptop. Use your personal Gmail.'}</small></span><span class="pair">${drive.linked() ? '<button type="button" class="ghost" id="dstop">Unlink</button><button type="button" class="solid" id="dsync">Sync now</button>' : '<button type="button" class="solid" id="dlink">Link Google Drive</button>'}</span></div>` : ''}
  <div class="row"><span><strong>Draw with a finger</strong><small>Once you use a stylus, fingers only move the page. Turn this on to draw with both.</small></span><button type="button" class="switch" role="switch" aria-checked="${fing}" aria-label="Draw with a finger" id="finger"></button></div>
  <div class="row"><span><strong>Pen sounds</strong><small>On iPhone, the ring switch must be on to hear them.</small></span><button type="button" class="switch" role="switch" aria-checked="${sound.on}" aria-label="Pen sounds" id="sounds"></button></div>
  <div class="row"><span><strong>Handwriting to text</strong><small>Writing done with this pen is sent to Google to be read. The other pens are not read.</small></span><button type="button" class="switch" role="switch" aria-checked="${localStorage.getItem('reader') === 'yes'}" aria-label="Handwriting to text" id="reader"></button></div>
  <div class="row"><span><strong>Backup</strong><small>${last ? 'Last saved ' + when(last).toLowerCase() : drive.linked() ? 'An extra copy you can keep anywhere' : 'Notebooks are only on this device until you save a backup'}</small></span><span class="pair"><button type="button" class="ghost" id="restore">Restore</button><button type="button" class="solid" id="backup">Save backup</button></span></div>
  <h3>Recently deleted</h3>${bin.length ? bin.map((b) => `<div class="row"><span><strong>${esc(b.name)}</strong><small>${when(b.deleted)}</small></span><span class="pair"><button type="button" class="ghost" data-kill="${b.id}">Delete forever</button><button type="button" class="ghost" data-back="${b.id}">Put back</button></span></div>`).join('') : '<p class="quiet">Nothing here.</p>'}
  <div class="foot"><button class="solid">Done</button></div></form>`;
  d.onclick = (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'dlink') drive.signIn();
    if (t.id === 'dsync') { d.close(); if (drive.token()) syncNow(); else drive.signIn(); }
    if (t.id === 'dstop') guard(async () => { await drive.unlink(); cloud('off'); settings(); toast('Unlinked. Your notebooks stay on this device.'); });
    if (t.id === 'finger') { const v = t.getAttribute('aria-checked') !== 'true'; t.setAttribute('aria-checked', v); localStorage.setItem('finger', v ? 'draw' : ''); }
    if (t.id === 'sounds') { sound.setOn(!sound.on); t.setAttribute('aria-checked', sound.on); soundIcon(); }
    if (t.id === 'reader') { const v = localStorage.getItem('reader') !== 'yes'; localStorage.setItem('reader', v ? 'yes' : ''); t.setAttribute('aria-checked', v); if (!v && ed.tool === 'script') tool('pen'); }
    if (t.id === 'backup') guard(backup).then(settings);
    if (t.id === 'restore') { d.close(); guard(restore); }
    if (t.dataset.back) guard(async () => { const b = books.find((x) => x.id === t.dataset.back); delete b.deleted; b.updated = Date.now(); await db.put('notebooks', b); await shelf(); settings(); });
    if (t.dataset.kill) { if (t.dataset.sure) guard(async () => { await purge(books.find((x) => x.id === t.dataset.kill)); await shelf(); settings(); }); else { t.dataset.sure = 1; t.textContent = 'Tap again to delete'; t.classList.add('danger'); } }
  };
  if (!d.open) d.showModal();
}

// ---- writing screen
const ed = new Editor($('#stage'), {
  change: changed, zoom: (z) => { $('#zoom').textContent = Math.round(z * 100) + '%'; }, touch: () => show(''), spill: () => toast('Some writing is outside this page. It is kept, so choose a bigger size to see it.'), tool: (t) => tool(t), hold: (i, p) => guard(() => lift(i, p)), typing: () => keyboard(), full: () => toast('This page is full. Add a new page, or make the words smaller.'),
  select: (i) => { const c = i && i.color && ed.tool === 'move' && (i.type === 'text' ? ed.style().color : i.color); if (c && ed.color !== c) { ed.color = c; marks(); } fonts(i && i.type === 'text' ? i : null); tools(i); },
  async read(strokes, before, again) {
    try { const t = await read(strokes, localStorage.getItem('lang') || 'en', before); if (!t) toast('That could not be read, so your handwriting is kept.'); return t; }
    catch (e) { toast(navigator.onLine ? 'The handwriting reader did not answer. Your handwriting is kept.' : 'This needs internet. Your handwriting is kept.', 'Try again', again); return ''; }
  },
});
const ink = () => ed.color;
let wheel, big, recent = JSON.parse(localStorage.getItem('recent') || 'null') || INKS.slice();
function rail() {
  $('#rail').innerHTML = `<div class="tools">${TOOLS.map((t) => `<button class="tool" data-tool="${t[0]}" aria-label="${t[1]}" title="${t[1]}">${svg(t[2], 26)}</button>`).join('')}</div><hr>
  <div class="inkrow"><div class="widths">${THICK.map((w, i) => `<button data-width="${i}" aria-label="${w[1]}" title="${w[1]}"><i style="width:${w[2]}px;height:${w[2]}px"></i></button>`).join('')}</div><hr>
  <div id="wheel"></div><div class="inks"></div></div><hr class="wide">
  <button id="side">${svg(I.side)}<span></span></button>`;
  wheel = new Wheel($('#wheel'), 96, paintWith);
  $('#colour').innerHTML = `<div class="head"><h2>Colour</h2><label class="hex">Code<input id="hex" maxlength="7" spellcheck="false" autocomplete="off" autocapitalize="characters"></label></div><div class="aims"></div><div id="bigwheel"></div><div class="inks neon" aria-label="Fluorescent colours">${NEON.map((c) => `<button data-ink="${c}" aria-label="Fluorescent ${c}"><i style="background:${c}"></i></button>`).join('')}</div><div class="inks mine"></div>${window.EyeDropper ? `<button class="ghost small" id="dropper">${svg('<path d="M3 17l1-4 7-7 3 3-7 7zM10 5l2-2a1.8 1.8 0 0 1 3 0l2 2a1.8 1.8 0 0 1 0 3l-2 2z"/>')}Pick from screen</button>` : ''}`;
  big = new Wheel($('#bigwheel'), 236, pour);
  $('#hex').onchange = (e) => { const v = e.target.value.replace(/[^0-9a-f]/gi, ''); e.target.blur(); if (v.length === 3 || v.length === 6) pour('#' + (v.length === 3 ? [...v].map((c) => c + c).join('') : v).toUpperCase(), true); else marks(); };
  if ($('#dropper')) $('#dropper').onclick = () => new window.EyeDropper().open().then((r) => { const h = r.sRGBHex; pour((h[0] === '#' ? h : '#' + h.match(/\d+/g).slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('')).toUpperCase(), true); }).catch(() => {});
  swatches(); marks();
}
// the last colours used stay within reach
function swatches() {
  const one = (c) => `<button data-ink="${c}" aria-label="Colour ${c}"><i style="background:${c}"></i></button>`;
  $('#rail .inks').innerHTML = recent.slice(0, 5).map(one).join('') + '<button data-more aria-label="Bigger colour wheel"><i class="wheel"></i></button>';
  $('#colour .mine').innerHTML = recent.map(one).join('');
}
function paintWith(c, done) {
  if (ed.tool === 'eraser') tool('pen', c);
  ed.color = c; if (!done) ed.tint(c);
  if (done) {
    ed.restyle({ color: c }); if (ed.tool !== 'move') remember();
    keepColour(c); fonts(fontFor); if (held) tools(held); else if (ed.tool === 'shape') tools(null);
  }
  marks();
}
// what the big colour panel is colouring just now
const AIMS = { ink: 'Colour', text: 'Text colour', mark: 'Highlight', line: 'Line colour', fill: 'Fill colour' };
let aim = 'ink', marker = '#FFF23A', filler = JSON.parse(localStorage.getItem('filler') || 'null') || '#FFF23A';
const shapeNow = () => (held && held.type === 'shape' ? held : ed.tool === 'shape' ? ed.shape : null);
const aimed = () => { const s = shapeNow(); return aim === 'mark' ? ed.style().h || marker : aim === 'fill' ? (s && s.fill !== 'none' && (s.fc || s.color || ink())) || filler : ink(); };
function fillWith(how) { // filling, see-through or not, and whether the outline shows
  ed.shape = { ...ed.shape, ...how }; if (held && held.type === 'shape') ed.change(held.id, how); else tools(null); aims();
}
function pour(c, done) {
  if (aim === 'mark') { if (done) { marker = c; ed.restyle({ h: c }); fonts(fontFor); keepColour(c); } else return; }
  else if (aim === 'fill') { const s = shapeNow(); filler = c; if (!done) { const p = held && document.querySelector('.item.sel .shape path'); if (p) { p.setAttribute('fill', c); if (held.fill === 'none') p.setAttribute('fill-opacity', 1); } return; } localStorage.setItem('filler', JSON.stringify(c)); fillWith({ fc: c, fill: s && s.fill === 'soft' ? 'soft' : 'solid' }); keepColour(c); }
  else { if (aim === 'line' && done && shapeNow() && shapeNow().bare) fillWith({ bare: undefined }); return paintWith(c, done); }
  marks();
}
function keepColour(c) { if (!recent.includes(c) && !NEON.includes(c)) { recent = [c, ...recent].slice(0, 12); localStorage.setItem('recent', JSON.stringify(recent)); swatches(); } }
function aims() { // the extra choices for a highlight or a filling
  const s = shapeNow(), b = (k, t, on) => `<button data-aim="${k}" aria-pressed="${!!on}">${t}</button>`; $('#colour h2').textContent = AIMS[aim];
  $('#colour .aims').innerHTML = aim === 'mark' ? b('nomark', 'No highlight', !ed.style().h) : aim === 'fill' && s ? b('none', 'No fill', s.fill === 'none') + b('soft', 'See-through', s.fill === 'soft') + b('solid', 'Solid', s.fill === 'solid') : aim === 'line' && s && !isLine(s.shape) ? b('bare', 'No line', s.bare) : '';
}
function openColour(what, up) { const same = open === 'colour' && aim === what; aim = what; $('#colour').classList.toggle('up', up); if (open === 'colour' && !same) { aims(); marks(); } else show(same ? '' : 'colour'); }
function marks() {
  document.documentElement.style.setProperty('--ink', ink());
  $$('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === ed.tool || (['stickers', 'image'].includes(b.dataset.tool) && open === b.dataset.tool)));
  $$('[data-width]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.width === ed.width));
  const now = aimed(); $$('#rail [data-ink]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ink === ink())); $$('#colour [data-ink]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ink === now));
  if (big) { if (!wheel.held) wheel.set(ink()); if (!big.held) big.set(now); if (document.activeElement !== $('#hex')) $('#hex').value = now; }
  $('#side span').textContent = document.body.dataset.side === 'right' ? 'To left' : 'To right';
}
// each pen remembers its own colour and thickness
const pens = JSON.parse(localStorage.getItem('pens2') || 'null') || Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem('pens') || '{}')).map(([t, p]) => [t, [p[0], ['highlighter', 'brush', 'marker'].includes(t) ? [2, 3, 4][p[1]] : 1]]));
const start = { highlighter: ['#D2A748', 3], brush: ['#A9553F', 2], marker: ['#4F7384', 2], round: ['#33383A', 2], shape: ['#2F4A3A', 2] };
const remember = () => { pens[ed.tool] = [ed.color, ed.width]; localStorage.setItem('pens2', JSON.stringify(pens)); };
function tool(t, keep) {
  if (t === 'image') return /Android/i.test(navigator.userAgent) ? show(open === 'image' ? '' : 'image') : guard(() => addPictures());
  if (t === 'script' && localStorage.getItem('reader') !== 'yes') return askReader();
  if (t === 'stickers') return show(open === 'stickers' ? '' : 'stickers');
  if (t === 'shape' && ed.tool === 'shape') return show(open === 'shape' ? '' : 'shape');
  ed.setTool(t); const p = pens[t] || start[t] || (t === 'move' || t === 'eraser' ? null : ['#2F4A3A', 1]);
  if (p) [ed.color, ed.width] = p; if (t === 'script' && ed.words()) ed.color = ed.words().color; if (keep) ed.color = keep;
  show(t === 'shape' ? 'shape' : ''); fonts(null); tools(null); marks();
}
function askReader() {
  const d = $('#menu'); d.innerHTML = `<form method="dialog" class="ask"><h2>Handwriting to text</h2><p>Write in your own handwriting. When you pause, it turns into the font you picked.</p><p>To read it, Fernleaf sends what you write with this pen to Google, so it needs internet. Use the other pens for anything confidential.</p><div class="foot"><button class="ghost">Not now</button><button class="solid" id="allow">Turn on</button></div></form>`;
  d.onclick = (e) => { if (e.target.id === 'allow') { localStorage.setItem('reader', 'yes'); tool('script'); } }; d.showModal();
}
// Android shows the camera for anything marked as a picture, so "Files" opens the file list instead
async function fromFiles() {
  if (window.showOpenFilePicker) { try { return await Promise.all((await window.showOpenFilePicker({ multiple: true, types: [{ description: 'Pictures', accept: { 'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'] } }] })).map((h) => h.getFile())); } catch (e) { if (e.name === 'AbortError') return []; } }
  return (await pick('application/octet-stream,.png,.jpg,.jpeg,.webp,.gif,.svg', true)).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(f.name));
}
async function addPictures(files) {
  files = files || await pick('image/*', true); const { shrink } = await import('./pdf.js');
  for (const f of files) { const s = await shrink(f), id = await db.putBlob(s.blob); ed.addPicture('image', id, f.name, 340, s.h / s.w); }
  if (files.length && window.DecompressionStream && !(navigator.connection && navigator.connection.saveData)) setTimeout(() => getReady().catch(() => {}), 800); // so cutting out is ready when it is wanted
}
// what can be done with the shape, picture or sticker that is picked
let held = null;
function tools(i) {
  held = i && i.type !== 'text' ? i : null; const b = $('#itembar'), drawing = ed.tool === 'shape', s = held && held.type === 'shape' ? held : !held && drawing ? ed.shape : null;
  b.hidden = !book || !(held || drawing); if (b.hidden) return;
  b.innerHTML = (s && !isLine(s.shape) ? `<button data-tone="fill"><i class="dot${s.fill === 'none' ? ' off' : s.fill === 'soft' ? ' thin' : ''}" style="--c:${s.fc || s.color || ink()}"></i>Fill</button>` : '') + (s ? `<button data-tone="line"><i class="dot ring${s.bare ? ' off' : ''}" style="--c:${s.color || ink()}"></i>Line</button>` : '')
    + (drawing && !held ? '<span class="say">Drag on the page to draw</span>' : '')
    + (held ? (held.type !== 'shape' ? `<button data-act="crop">${svg('<path d="M6 2v12h12M2 6h12v12"/>')}Crop</button>` : '') + (held.type === 'image' ? `<button data-act="lift">${svg('<circle cx="5.500" cy="5" r="2.500"/><circle cx="5.500" cy="15" r="2.500"/><path d="M7.500 6.500L17 14M7.500 13.500L17 6"/>')}Cut out</button>` : '') + '<button data-act="copy">Copy</button><button data-act="front">To front</button><button data-act="back">To back</button>' : '');
}
function shapeBox() {
  $('#shapebox').innerHTML = SHAPES.map(([k, t]) => `<button data-shape="${k}" aria-label="${t}" title="${t}" aria-pressed="${ed.shape.shape === k}"><svg viewBox="-1 -1 30 ${isLine(k) ? 30 : 30}" style="stroke-width:2"><path transform="${isLine(k) ? 'rotate(-35 14 14)' : ''}" d="${isLine(k) ? shapePath(k, 28, 28, 2) : shapePath(k, 28, k === 'cloud' ? 21 : 28, 2)}" stroke-dasharray="${dash(k, 2).join(' ')}"/></svg></button>`).join('');
}
async function lift(i, p) { // an object from a picture becomes a sticker, on the page and in the sticker tray
  if ($('#crop').open) return; const on = ed.page, r = await cutout($('#crop'), await srcOf(i), p); if (!r || ed.page !== on) return;
  const id = await db.putBlob(r.blob), name = 'Cut-out'; await db.put('stickers', { id: db.uid(), name, blob: id, ratio: r.ratio, updated: Date.now() });
  ed.addCut(i, id, name, r); soon(); toast('Sticker made. It is also saved under Stickers.');
}
let fontFor = null, peek;
const pt = (px) => Math.round(px * 7.5) / 10;
const curFont = () => ed.style();
function fonts(i) {
  const on = ed.tool === 'text' || ed.tool === 'script' || !!i, bar = $('#fonts'); fontFor = i || null; bar.hidden = !on || !book;
  if (!on) { if (open === 'font' || open === 'size') show(''); return; }
  const f = curFont(), lang = localStorage.getItem('lang') || 'en';
  const html = `<button data-open="font" aria-expanded="${open === 'font'}" aria-label="Font: ${esc(f.font)}"><span style="font-family:'${esc(f.font)}'">${esc(f.font)}</span>${svg(I.down)}</button><span class="size"><input id="pt" inputmode="decimal" aria-label="Font size in points" value="${pt(f.size)}" autocomplete="off"><button data-open="size" aria-expanded="${open === 'size'}" aria-label="Font sizes">${svg(I.down)}</button></span><span class="step"><button data-step="-1" aria-label="Smaller text">A</button><button data-step="1" aria-label="Bigger text">A</button></span>${ed.tool !== 'script' && /[^\n]\n[^\n]/.test(f.text || '') ? '<span class="keys"><button data-key="join" title="Let the lines fill the box">Join lines</button></span>' : ''}${ed.tool === 'script' ? `<label class="lang">${svg(I.down)}<select id="lang" aria-label="Language you write in">${LANGS.map((l) => `<option value="${l[0]}" ${l[0] === lang ? 'selected' : ''}>${l[1]}</option>`).join('')}</select></label><span class="keys"><button data-key="back" aria-label="Erase the last word" title="Erase the last word">${svg('<path d="M7.500 4.500H17v11H7.500L2.500 10zM10 8l4 4M14 8l-4 4"/>')}</button><button data-key="enter" title="Next line">${svg('<path d="M16 4.500V11H4.500M8 7.500L4.500 11 8 14.500"/>')}Enter</button><button data-key="spot" title="Start somewhere else on the page">New spot</button></span>` : ''}<span class="fmt">${[['b', 'Bold', '<b>B</b>'], ['i', 'Italic', '<em>I</em>'], ['u', 'Underline', '<u>U</u>'], ['s', 'Strike through', '<s>S</s>']].map((k) => `<button data-fmt="${k[0]}" aria-label="${k[1]}" title="${k[1]}" aria-pressed="${!!f[k[0]]}">${k[2]}</button>`).join('')}<button class="tint" data-open="colour" data-for="text" aria-label="Text colour" title="Text colour"><span>A</span><i style="background:${f.color}"></i></button><button class="tint" data-open="colour" data-for="mark" aria-label="Highlight" title="Highlight"><span class="mk" style="background:${f.h || 'transparent'}">ab</span><i style="background:${f.h || marker}"></i></button>${[['l', 'Left', 'M3 5h14M3 10h8M3 15h11'], ['c', 'Centre', 'M3 5h14M6 10h8M4.500 15h11'], ['r', 'Right', 'M3 5h14M9 10h8M6 15h11']].map((k) => `<button data-fmt="al" data-v="${k[0]}" aria-label="Align ${k[1]}" title="Align ${k[1]}" aria-pressed="${f.al === k[0]}">${svg(`<path d="${k[2]}"/>`)}</button>`).join('')}<button data-fmt="list" data-v="dot" aria-label="Bullet list" title="Bullet list">${svg('<path d="M8 5h9M8 10h9M8 15h9M3.500 5h.01M3.500 10h.01M3.500 15h.01"/>')}</button><button data-fmt="list" data-v="num" aria-label="Numbered list" title="Numbered list">${svg('<path d="M9 5h8M9 10h8M9 15h8M3 3.800l1.200-.8v4M2.800 12.200c.5-1.200 2.300-.9 2.100.3-.1.8-1.400 1.500-2.100 2.500h2.400"/>')}</button></span>`;
  if (bar.kept !== html || !bar.firstChild) { bar.innerHTML = html; bar.kept = html; } document.body.style.setProperty('--fh', bar.offsetHeight + 'px');
}
function keyboard() { // lifts the page and the font bar clear of the on-screen keyboard
  const v = window.visualViewport; if (!v || !book) return; const k = innerHeight - v.height - v.offsetTop, up = k > 120 && v.scale < 1.05 && document.activeElement && document.activeElement.classList.contains('txt');
  document.body.toggleAttribute('data-keys', !!up); document.body.style.setProperty('--k', (up ? Math.round(k) : 0) + 'px'); ed.above(up ? v.offsetTop + v.height - $('#fonts').offsetHeight - 34 : 0);
}
const KEYS = { join: () => { const i = curFont(); if (i.id) ed.joinLines(i.id); }, back: () => ed.backspace(), enter: () => ed.enter(), spot: () => { ed.newSpot(); toast('Now write where the new words should start.'); } };
function restyle(c) { ed.restyle(c); fonts(fontFor && ed.page && ed.page.items.find((q) => q.id === fontFor.id) || fontFor); }
function setPoints(v) { const n = parseFloat(String(v).replace(',', '.')); if (n >= 1 && n <= 1000) restyle({ size: n * 4 / 3 }); else fonts(fontFor); }
function sizeList() { const now = pt(curFont().size), b = $('#sizebox'); b.innerHTML = POINTS.map((p) => `<button data-pt="${p}" aria-pressed="${p === now}">${p}</button>`).join(''); const c = $('[aria-pressed=true]', b); if (c) b.scrollTop = c.offsetTop - 120; }
async function fontList() {
  const b = $('#fontbox'), now = curFont().font;
  b.innerHTML = `<label class="search">${svg(I.find)}<input id="fq" type="search" placeholder="Search Google Fonts" aria-label="Search fonts" autocomplete="off"></label><div class="rows"></div>`;
  let all = {}; try { all = await type.google(); } catch (e) { /* the saved fonts are still listed */ }
  const KIND = [['handwriting', 'Handwriting'], ['display', 'Decorative'], ['serif', 'Classic'], ['sans-serif', 'Clean'], ['monospace', 'Typewriter']], rows = $('.rows', b);
  if (peek) peek.disconnect();
  peek = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { peek.unobserve(e.target); type.preview(e.target.dataset.add).then((f) => { if (f) $('span', e.target).style.fontFamily = '"' + f + '"'; }); } }), { root: rows, rootMargin: '120px' });
  const draw = () => {
    const q = $('#fq').value.trim().toLowerCase(), add = type.added(), mine = [...add, ...FONTS], hit = (n) => !q || n.toLowerCase().includes(q), own = mine.filter(hit);
    let html = own.length ? '<h3>Your fonts</h3>' + own.map((n) => `<div class="fr"><button data-font="${esc(n)}" aria-pressed="${n === now}"><span style="font-family:'${esc(n)}'">${esc(n)}</span></button>${add.includes(n) ? `<button class="drop" data-unfont="${esc(n)}" aria-label="Remove ${esc(n)}">${svg(I.x)}</button>` : ''}</div>`).join('') : '', any = own.length > 0;
    for (const [k, t] of KIND) {
      const l = (all[k] || []).filter((n) => hit(n) && !mine.includes(n.split(':')[0])); if (!l.length) continue; any = true;
      html += `<h3>${t} <small>Google Fonts</small></h3>` + l.map((n) => `<div class="fr"><button data-add="${esc(n)}"><span>${esc(n.split(':')[0])}</span>${svg(I.plus)}</button></div>`).join('');
    }
    rows.innerHTML = any ? html : '<p class="quiet">No font with that name.</p>'; rows.scrollTop = 0; $$('[data-add]', rows).forEach((x) => peek.observe(x));
  };
  $('#fq').oninput = draw; draw();
}
async function show(name) {
  if (open === name && !name) return;
  open = name; for (const n of ['font', 'size', 'image', 'shape']) $('#' + n + 'box').hidden = name !== n;
  $('#colour').hidden = name !== 'colour'; $('#pagebox').hidden = name !== 'page'; $('#tray').hidden = name !== 'stickers'; $('#pdfbox').hidden = name !== 'pdf'; $('#pagesbox').hidden = name !== 'pages';
  $$('[data-open]').forEach((b) => b.setAttribute('aria-expanded', b.dataset.open === name)); marks();
  if (name === 'page') pageBoxUI(); if (name === 'font') await fontList(); if (name === 'size') sizeList(); if (name === 'colour') { aims(); marks(); } if (name === 'shape') shapeBox(); if (name === 'stickers') await tray();
}
let set = 'all';
async function tray() {
  const mine = (await db.all('stickers')).filter((m) => !m.gone), own = set === 'all' || set === 'mine' ? mine : [], list = STICKERS.filter((s) => set === 'all' || s[3] === set);
  $('#tray').innerHTML = `<div class="head"><h2>Stickers</h2><button class="ghost small" id="addsticker">${svg(I.plus)}Add yours</button></div><div class="sets">${STICKER_SETS.map((t) => `<button data-set="${t[0]}" aria-pressed="${t[0] === set}">${t[1]}</button>`).join('')}</div><div class="grid">${own.map((m) => `<span class="mine"><button data-own="${m.id}" aria-label="Add ${esc(m.name)}"><img alt=""></button><button class="drop" data-forget="${m.id}" aria-label="Remove ${esc(m.name)} from your stickers">${svg(I.x)}</button></span>`).join('')}${list.map((s) => `<button data-sticker="${s[0]}" aria-label="Add ${s[1]}"><img src="${sticker(s[0])}" alt="" loading="lazy"></button>`).join('')}</div>${set === 'mine' && !mine.length ? '<p class="quiet">Tap “Add yours” to keep your own stickers here.</p>' : ''}`;
  const on = $('.sets [aria-pressed=true]'); on.parentNode.scrollLeft = on.offsetLeft - 60;
  for (const m of own) db.blobUrl(m.blob).then((u) => { const e = $(`[data-own="${m.id}"] img`); if (e) e.src = u; });
}
const ratio = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok((i.naturalHeight / i.naturalWidth) || 1); i.onerror = () => ok(1); i.src = src; });
function pageBoxUI() {
  const p = pages[index], fixed = p.size === 'PDF';
  $('#pagebox').innerHTML = (fixed ? '<p class="quiet">This page keeps the size of the file you imported.</p>' : `<h2>Page size</h2><div class="sizegrid">${Object.entries(SIZES).map(([n, s]) => `<button data-size="${n}" aria-pressed="${p.size === n}"><i class="${s ? '' : 'inf'}" style="width:${s ? s[0] / 1587 * 50 : 46}px;height:${s ? s[1] / 1587 * 50 : 34}px"></i>${n}</button>`).join('')}</div>
  ${SIZES[p.size] ? `<div class="two"><button data-turn="" aria-pressed="${!p.landscape}">Portrait</button><button data-turn="1" aria-pressed="${!!p.landscape}">Landscape</button></div>` : ''}<h2>Paper</h2><div class="four">${PAPERS.map((n) => `<button data-paper="${n}" aria-pressed="${p.paper === n}">${n}</button>`).join('')}</div>`);
}
const sizeName = (p) => p.size === 'Infinite' ? 'Infinite canvas' : p.size === 'PDF' ? 'Document' : p.size + (p.landscape ? ' landscape' : '');
async function turn(n) {
  if (document.activeElement && document.activeElement.classList.contains('txt')) document.activeElement.blur();
  await flush(); index = Math.max(0, Math.min(pages.length - 1, n)); book.at = index; show('');
  const p = pages[index]; await ed.load(p);
  counts(); $('#undo').disabled = $('#redo').disabled = true;
}
function counts() { $('#sizename').textContent = sizeName(pages[index]); $('#count').textContent = (index + 1) + ' / ' + pages.length; $('#prev').disabled = !index; $('#next').disabled = index === pages.length - 1; }
async function addPage() { const p = blank(book, pages[index].size === 'PDF' ? { size: 'A4', paper: 'Plain' } : pages[index]); await flush(); pages.splice(index + 1, 0, p); book.pages = pages.map((x) => x.id); await db.put('pages', p); await db.put('notebooks', book); await turn(index + 1); }
async function dropPage() {
  const i = index, p = pages[i]; await flush(); p.deleted = p.updated = Date.now(); pages.splice(i, 1);
  if (!pages.length) { const n = blank(book); pages.push(n); await db.put('pages', n); }
  const keep = async () => { book.pages = pages.map((x) => x.id); book.updated = Date.now(); await db.put('pages', p); await db.put('notebooks', book); }; await keep(); await turn(Math.min(i, pages.length - 1));
  const b = book; toast('Page deleted', 'Undo', async () => { if (book !== b) return; delete p.deleted; p.updated = Date.now(); pages.splice(i, 0, p); await keep(); turn(i); });
}
async function savePdf(which) { show(''); await flush(); busy('Making your PDF'); const { exportPdf } = await import('./pdf.js'); const list = which === 'one' ? [pages[index]] : pages, blob = await exportPdf(book.name, list, busy); busy(''); await give(blob, fileName(book.name) + (which === 'one' && pages.length > 1 ? ' page ' + (index + 1) : '') + '.pdf'); }

async function route() {
  await flush(); const id = location.hash.slice(1); dirty.clear(); show('');
  const b = id && await db.get('notebooks', id);
  if (!b || b.deleted) { book = null; ed.page = null; document.body.dataset.view = 'shelf'; $('#fonts').hidden = $('#itembar').hidden = true; if (id) history.replaceState(null, '', location.pathname); document.title = 'Fernleaf'; await shelf(); if (state === 'done') soon(800); return; }
  book = b; const got = new Map((await db.pagesOf(id)).map((p) => [p.id, p]));
  pages = b.pages.map((x) => got.get(x)).filter((p) => p && !p.deleted); if (!pages.length) { const p = blank(b); pages = [p]; b.pages = [p.id]; await db.put('pages', p); }
  document.body.dataset.view = 'page'; document.title = b.name + ' · Fernleaf'; $('#title').textContent = b.name; marks(); ed.measure(); await turn(b.at || 0); tools(null); if (ed.tool === 'text') fonts(null);
}

// ---- wiring
document.body.dataset.side = localStorage.getItem('side') || 'left';
$('#bar').innerHTML = `<div><button class="icon" id="back" aria-label="Back to notebooks">${svg(I.back)}</button><h1 id="title"></h1></div>
<div><span class="pager"><button id="prev" aria-label="Previous page">${svg(I.prev)}</button><span id="count"></span><button id="next" aria-label="Next page">${svg(I.next)}</button><button id="addpage" aria-label="Add a page">${svg(I.plus)}</button><button data-open="pages" aria-label="Page options">${svg(I.more)}</button></span><button class="pill" data-open="page" aria-label="Page size and paper">${svg(I.page)}<span id="sizename"></span></button><button class="pill" id="zoom" aria-label="Fit the page"></button></div>
<div><button class="icon" id="undo" aria-label="Undo">${svg(I.undo)}</button><button class="icon" id="redo" aria-label="Redo">${svg(I.redo)}</button><button class="icon" id="sound" aria-label="Pen sounds"></button><button class="solid" data-open="pdf" aria-label="Save as PDF">${svg(I.pdf)}<span>Save as PDF</span></button></div>`;
$('#pdfbox').innerHTML = '<button data-pdf="one">This page</button><button data-pdf="all">Whole notebook</button>';
$('#pagesbox').innerHTML = `<button id="droppage">${svg(I.bin)}Delete this page</button>`;
const soundIcon = () => { $('#sound').innerHTML = svg(sound.on ? I.loud : I.mute); $('#sound').setAttribute('aria-pressed', sound.on); }; soundIcon(); rail(); tool('pen');
$('#back').onclick = () => { location.hash = ''; }; $('#undo').onclick = () => { ed.undo(); changed(); }; $('#redo').onclick = () => { ed.redo(); changed(); };
$('#sound').onclick = () => { sound.setOn(!sound.on); soundIcon(); toast(sound.on ? 'Pen sounds on' : 'Pen sounds off'); }; $('#zoom').onclick = () => ed.fit();
$('#count').onclick = () => ed.fit(); $('#prev').onclick = () => turn(index - 1); $('#next').onclick = () => turn(index + 1); $('#addpage').onclick = () => guard(addPage); $('#droppage').onclick = () => guard(dropPage);
$('#bar').addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) { if (b.dataset.open === 'pdf' && pages.length === 1) guard(() => savePdf('all')); else show(open === b.dataset.open ? '' : b.dataset.open); } });
$('#pdfbox').onclick = (e) => { const b = e.target.closest('button'); if (b) guard(() => savePdf(b.dataset.pdf)); };
$('#shapebox').onclick = (e) => { const b = e.target.closest('button'); if (b) { ed.shape = { ...ed.shape, shape: b.dataset.shape }; show(''); tools(null); } };
$('#itembar').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return; const { act } = b.dataset, i = held;
  if (b.dataset.tone) return openColour(b.dataset.tone, true);
  if (act === 'copy') ed.copy(i.id); if (act === 'front') ed.order(i.id, true); if (act === 'back') ed.order(i.id, false);
  if (act === 'lift') guard(() => lift(i));
  if (act === 'crop') guard(async () => { const r = await crop($('#crop'), await srcOf(i), i.crop); if (r && ed.page && ed.page.items.some((q) => q.id === i.id)) ed.cropTo(i.id, r); });
};
$('#imagebox').innerHTML = '<button data-from="photos">Photos</button><button data-from="files">Files</button>';
$('#imagebox').onclick = (e) => { const b = e.target.closest('button'); if (b) { show(''); guard(async () => addPictures(b.dataset.from === 'files' ? await fromFiles() : null)); } };
$('#rail').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
  if (s.tool) tool(s.tool);
  if (s.width) { ed.width = +s.width; if (held && held.type === 'shape') ed.change(held.id, { sw: EDGE[ed.width] }); if (ed.tool !== 'move') remember(); marks(); }
  if (s.ink) paintWith(s.ink, true);
  if ('more' in s) openColour('ink', false);
  if (b.id === 'side') { document.body.dataset.side = document.body.dataset.side === 'right' ? 'left' : 'right'; localStorage.setItem('side', document.body.dataset.side); marks(); if (!ed.moved) ed.fit(); }
});
$('#colour').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ink],[data-aim]'); if (!b) return; const k = b.dataset.aim;
  if (b.dataset.ink) { if ($('#colour').classList.contains('up') && aim !== 'fill') show(''); return pour(b.dataset.ink, true); }
  if (k === 'nomark') { show(''); ed.restyle({ h: null }); return fonts(fontFor); }
  if (k === 'bare') { const s = shapeNow(), bare = s.bare ? undefined : true; fillWith({ bare, ...(bare && s.fill === 'none' ? { fill: 'solid', fc: filler } : {}) }); } else fillWith({ fill: k, ...(k === 'none' ? { bare: undefined } : { fc: shapeNow().fc || filler }) }); marks();
});
// pressing a button must not close the keyboard or lose the chosen words
for (const k of ['#fonts', '#colour', '#sizebox', '#fontbox']) $(k).addEventListener('mousedown', (e) => { if (!e.target.closest('input,select')) e.preventDefault(); });
let soonSel; document.addEventListener('selectionchange', () => { const a = document.activeElement; if (!a || !a.classList.contains('txt') || soonSel) return; soonSel = requestAnimationFrame(() => { soonSel = 0; if (document.activeElement === a && fontFor) { fonts(fontFor); if (open === 'colour') { aims(); marks(); } } }); });
if (window.visualViewport) for (const n of ['resize', 'scroll']) visualViewport.addEventListener(n, keyboard);
$('#fonts').onclick = (e) => { const y = e.target.closest('[data-key]'); if (y) return KEYS[y.dataset.key](); const m = e.target.closest('[data-fmt]'); if (m) { const k = m.dataset.fmt, v = m.dataset.v; if (k === 'list') { if (!ed.list(v)) toast('Tap some words first, then choose a list.'); } else restyle({ [k]: v || !ed.style()[k] }); return fonts(fontFor); } const k = e.target.closest('[data-step]'); if (k) { const n = pt(curFont().size), d = n <= 14 ? 1 : n <= 40 ? 2 : 6; const to = Math.max(6, (+k.dataset.step > 0 ? Math.floor(n) : Math.ceil(n)) + d * k.dataset.step), w = ed.style(); if (w.id && !w.part && w.mixed && w.mixed.z) return restyle({ scale: to / n }); return setPoints(to); } const b = e.target.closest('[data-open]'); if (b) { const n = b.dataset.open; if (n === 'colour') return openColour(b.dataset.for, true); show(open === n ? '' : n); } };
$('#fonts').addEventListener('change', (e) => { if (e.target.id === 'pt') setPoints(e.target.value); if (e.target.id === 'lang') localStorage.setItem('lang', e.target.value); });
$('#fonts').addEventListener('focusin', (e) => { if (e.target.id === 'pt') setTimeout(() => e.target.select(), 0); });
$('#fonts').addEventListener('keydown', (e) => { if (e.target.id === 'pt' && e.key === 'Enter') e.target.blur(); });
$('#sizebox').onclick = (e) => { const b = e.target.closest('button'); if (b) { show(''); setPoints(b.dataset.pt); } };
$('#fontbox').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
  if (s.font) { show(''); restyle({ font: s.font }); }
  if (s.unfont) guard(async () => { await type.forget(s.unfont); await fontList(); });
  if (s.add) guard(async () => { b.disabled = true; try { const n = await type.add(s.add); show(''); restyle({ font: n }); toast(n + ' added to your fonts'); } finally { b.disabled = false; } });
};
$('#pagebox').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; $('#toast').hidden = true; const s = b.dataset; ed.setPage(s.size ? { size: s.size } : s.paper ? { paper: s.paper } : { landscape: !!s.turn }); $('#sizename').textContent = sizeName(pages[index]); pageBoxUI(); };
$('#tray').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.set) { set = b.dataset.set; return tray(); }
  if (b.id === 'addsticker') return guard(async () => { const files = await pick('image/*', true), { shrink } = await import('./pdf.js'); for (const f of files) { const s = await shrink(f, 1000); await db.put('stickers', { id: db.uid(), name: f.name.replace(/\.[^.]+$/, ''), blob: await db.putBlob(s.blob), ratio: s.h / s.w, updated: Date.now() }); } await tray(); });
  if (b.dataset.forget) return guard(async () => { await db.put('stickers', { id: b.dataset.forget, gone: true, updated: Date.now() }); await tray(); soon(); });
  guard(async () => {
    if (b.dataset.own) { const m = await db.get('stickers', b.dataset.own); ed.addPicture('image', m.blob, m.name, 170, m.ratio); }
    else { const s = STICKERS.find((x) => x[0] === b.dataset.sticker); ed.addPicture('sticker', s[0], s[1], s[2], await ratio(sticker(s[0]))); }
  });
};
$('#books').onclick = (e) => {
  if (e.target.closest('#new')) return bookForm();
  const m = e.target.closest('[data-menu]'); if (!m) return; const b = books.find((x) => x.id === m.dataset.menu), d = $('#menu');
  d.innerHTML = `<form method="dialog"><h2>${esc(b.name)}</h2><button data-do="edit">Name and cover</button><button data-do="bin">Delete</button><button>Cancel</button></form>`;
  d.onclick = (v) => { const a = v.target.closest('button'); if (!a && v.target === d) d.close(); if (a && a.dataset.do === 'edit') bookForm(b); if (a && a.dataset.do === 'bin') guard(() => removeBook(b.id)); }; d.showModal();
};
$('#chips').onclick = (e) => { const b = e.target.closest('button'); if (b) { filter = b.dataset.kind; shelf(); } };
let st; $('#search').oninput = (e) => { query = e.target.value; clearTimeout(st); st = setTimeout(shelf, 150); };
$('#import').onclick = importDocs; $('#gear').onclick = settings; $('#cloud').onclick = cloudTap;
addEventListener('keydown', (e) => {
  if (!book || e.target.closest('.txt,input')) { if (e.key === 'Escape') e.target.blur(); return; }
  const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  if (c && k === 'z') { e.preventDefault(); (e.shiftKey ? $('#redo') : $('#undo')).click(); } else if (c && k === 'y') { e.preventDefault(); $('#redo').click(); }
  else if ((k === 'delete' || k === 'backspace') && ed.sel) { const id = ed.sel; ed.select(null); ed.commit({ items: ed.page.items.filter((i) => i.id !== id) }); }
  else if (ed.tool === 'script' && (k === 'enter' || k === 'backspace')) { e.preventDefault(); KEYS[k === 'enter' ? 'enter' : 'back'](); }
  else if (k === 'escape') { show(''); ed.select(null); }
});
addEventListener('paste', (e) => { const f = book && !e.target.closest('.txt,input') && [...(e.clipboardData ? e.clipboardData.files : [])].find((x) => x.type.startsWith('image/')); if (f) guard(async () => { const { shrink } = await import('./pdf.js'), s = await shrink(f); ed.addPicture('image', await db.putBlob(s.blob), 'Pasted picture', 340, s.h / s.w); }); });
addEventListener('hashchange', () => guard(route)); document.addEventListener('gesturestart', (e) => e.preventDefault());
begin();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => { if (!r) return; const look = () => { if (!document.hidden) r.update().catch(() => {}); }; document.addEventListener('visibilitychange', look); setInterval(look, 1800000); }).catch(() => {});
  // a newer Fernleaf has been saved on this device: offer it, and stay until it is taken
  if (had) navigator.serviceWorker.addEventListener('controllerchange', () => { toast('A new version of Fernleaf is ready', 'Update now', async () => { if (document.activeElement) document.activeElement.blur(); await flush(); location.reload(); }); clearTimeout(toastTimer); });
}
window.fernleaf = { ed, flush, pages: () => pages };
