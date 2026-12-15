// Keeps notebooks the same on every device through a private folder in the owner's Google Drive.
// Only Fernleaf can see that folder, and Fernleaf can see nothing else in the Drive.
import * as db from './db.js';
import { CLIENT } from './config.js';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata', API = 'https://www.googleapis.com/drive/v3/', UP = 'https://www.googleapis.com/upload/drive/v3/files';
const KIND = { n: 'notebooks', p: 'pages', s: 'stickers', f: 'fonts', b: 'blobs' };
const ls = localStorage, home = () => location.origin + location.pathname.replace(/index\.html$/, '');
export const ready = () => !!CLIENT;
export const linked = () => ls.getItem('drive') === 'on';
export const account = () => ls.getItem('driveMail') || '';
export const last = () => +ls.getItem('driveLast') || 0;
export const token = () => { const t = JSON.parse(ls.getItem('driveToken') || 'null'); return t && t.until > Date.now() + 60000 ? t.value : ''; };

// ---- signing in: the page goes to Google and comes straight back
export function signIn(quiet) {
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  ls.setItem('driveState', JSON.stringify({ state, back: location.hash.slice(1), quiet: !!quiet })); ls.setItem('driveTry', Date.now());
  const q = new URLSearchParams({ client_id: CLIENT, redirect_uri: home(), response_type: 'token', scope: SCOPE, state, include_granted_scopes: 'false' });
  if (account()) q.set('login_hint', account());
  q.set('prompt', quiet ? 'none' : account() ? 'consent' : 'select_account consent');
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
}
// reads Google's answer from the address. Returns '' when there is none, else 'ok', 'again' or 'no'
export function landed() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has('state') || !(h.has('access_token') || h.has('error'))) return '';
  const was = JSON.parse(ls.getItem('driveState') || '{}'); ls.removeItem('driveState');
  history.replaceState(null, '', location.pathname + (was.back && was.state === h.get('state') ? '#' + was.back : ''));
  if (was.state !== h.get('state')) return 'no';
  if (h.has('error')) return was.quiet ? 'again' : 'no';
  if (!(h.get('scope') || SCOPE).includes('drive.appdata')) return 'no';
  ls.setItem('driveToken', JSON.stringify({ value: h.get('access_token'), until: Date.now() + (+h.get('expires_in') || 3600) * 1000 })); ls.setItem('drive', 'on'); ls.removeItem('driveAsk');
  return 'ok';
}
export const needsTap = () => linked() && !token() && ls.getItem('driveAsk') === '1';
export const askNext = () => ls.setItem('driveAsk', '1');
// a quick, silent trip to Google when the hour-long pass has run out; never while offline, and never in a loop
export async function renew() {
  if (!linked() || token() || needsTap() || !navigator.onLine || Date.now() - (+ls.getItem('driveTry') || 0) < 120000) return false;
  try { const c = new AbortController(), t = setTimeout(() => c.abort(), 3000); await fetch('https://www.googleapis.com/generate_204', { mode: 'no-cors', cache: 'no-store', signal: c.signal }); clearTimeout(t); } catch (e) { return false; }
  signIn(true); return true;
}
export async function unlink() {
  const t = token(); if (t) fetch('https://oauth2.googleapis.com/revoke?token=' + t, { method: 'POST', mode: 'no-cors' }).catch(() => {});
  for (const k of ['drive', 'driveMail', 'driveToken', 'driveLast', 'driveAsk', 'driveTry']) ls.removeItem(k);
  await db.clear('sync');
}

// ---- Drive
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(url, o = {}, n = 0) {
  const r = await fetch(url, { ...o, headers: { Authorization: 'Bearer ' + token(), ...(o.headers || {}) } });
  if (r.ok) return r;
  if (r.status === 401) { ls.removeItem('driveToken'); throw Object.assign(new Error('signed out'), { auth: true }); }
  const text = await r.text();
  if (/storageQuota/i.test(text)) throw new Error('Your Google Drive is full, so Fernleaf could not sync.');
  if ((r.status === 429 || r.status >= 500 || /rateLimit/i.test(text)) && n < 4) { await wait(700 * 2 ** n + Math.random() * 400); return call(url, o, n + 1); }
  throw Object.assign(new Error(/accessNotConfigured|has not been used/i.test(text) ? 'The Google Drive API is not switched on yet for Fernleaf.' : 'Google Drive did not answer (' + r.status + ').'), { status: r.status });
}
async function list() {
  const out = new Map(), extra = []; let page = '';
  do {
    const d = await (await call(API + 'files?spaces=appDataFolder&pageSize=1000&fields=nextPageToken,files(id,name,appProperties)' + (page ? '&pageToken=' + page : ''))).json();
    for (const f of d.files) { const e = { file: f.id, u: +(f.appProperties || {}).u || 0, nb: (f.appProperties || {}).nb || '' }, o = out.get(f.name); if (o) extra.push(o.u >= e.u ? e : o); if (!o || e.u > o.u) out.set(f.name, e); }
    page = d.nextPageToken;
  } while (page);
  for (const e of extra) await drop(e.file);
  return out;
}
const drop = (id) => call(API + 'files/' + id, { method: 'DELETE' }).catch((e) => { if (e.status !== 404) throw e; });
async function send(name, u, nb, body, file) {
  const meta = { name, appProperties: { u: String(u), nb: nb || '' }, ...(file ? {} : { parents: ['appDataFolder'] }) }, url = UP + (file ? '/' + file : ''), method = file ? 'PATCH' : 'POST';
  if (body.size > 4e6) {
    const r = await call(url + '?uploadType=resumable&fields=id', { method, headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': body.type || 'application/octet-stream' }, body: JSON.stringify(meta) });
    return (await (await call(r.headers.get('Location'), { method: 'PUT', body })).json()).id;
  }
  const b = 'fernleaf' + Math.random().toString(36).slice(2);
  const all = new Blob(['--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + b + '\r\nContent-Type: ' + (body.type || 'application/octet-stream') + '\r\n\r\n', body, '\r\n--' + b + '--']);
  return (await (await call(url + '?uploadType=multipart&fields=id', { method, headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: all })).json()).id;
}
const b64 = (buf) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.readAsDataURL(new Blob([buf])); });
const raw = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)).buffer;
async function pack(k, r) {
  if (k === 'b') return new Blob([r.data], { type: r.type || 'application/octet-stream' });
  if (k === 'f' && r.faces) r = { ...r, faces: await Promise.all(r.faces.map(async (x) => ({ range: x.range, data: await b64(x.data) }))) };
  return new Blob([JSON.stringify(r)], { type: 'application/json' });
}
async function fetchRec(k, id, e) {
  const r = await call(API + 'files/' + e.file + '?alt=media');
  if (k === 'b') { const b = await r.blob(); return { id, type: b.type || r.headers.get('Content-Type') || '', data: await b.arrayBuffer(), updated: e.u }; }
  const d = await r.json(); if (k === 'f' && d.faces) d.faces = d.faces.map((x) => ({ range: x.range, data: raw(x.data) })); return d;
}
const each = async (arr, fn) => { let i = 0; const one = async () => { while (i < arr.length) await fn(arr[i++]); }; await Promise.all([one(), one(), one(), one()]); };
const mark = (key, u) => db.put('sync', { id: key, u });

// ---- one round of syncing
let now = null, more = false;
export function sync(on) { if (now) { more = true; return now; } now = round(on).finally(() => { now = null; if (more) { more = false; } }); return now; }
async function round(on) {
  if (!account()) { const d = await (await call(API + 'about?fields=user(emailAddress)')).json(); if (d.user) ls.setItem('driveMail', d.user.emailAddress); }
  const far = await list(), base = new Map((await db.all('sync')).map((x) => [x.id, x.u])), changed = new Set(); let both = 0;
  const books = new Map((await db.all('notebooks')).map((b) => [b.id, b])), local = (id) => { const b = books.get(id); return !!(b && b.local); };

  // 1. notebooks first, because they say which pages belong and what was deleted
  for (const name of new Set([...[...books.keys()].map((i) => 'n-' + i), ...[...far.keys()].filter((x) => x.startsWith('n-'))])) {
    const id = name.slice(2), mine = books.get(id), e = far.get(name);
    if (mine && mine.local) { // kept on this device only: take it out of Drive and off the other devices
      if (e && base.get(name) !== 'local') { const u = Date.now(); await send(name, u, id, await pack('n', { id, name: '', purged: true, deleted: u, updated: u }), e.file); }
      if (e || base.has(name)) await mark(name, 'local'); continue;
    }
    const u = mine ? mine.updated || 0 : -1, b = base.get(name);
    if (!e) { if (mine && !(mine.purged && b === undefined)) { await send(name, u, id, await pack('n', mine)); await mark(name, u); } continue; }
    if (mine && e.u === u) { if (b !== u) await mark(name, u); continue; }
    if (mine && e.u === b) { await send(name, u, id, await pack('n', mine), e.file); await mark(name, u); continue; }
    const theirs = await fetchRec('n', id, e);
    if (theirs.purged) { if (mine && !mine.purged && u > e.u && b !== undefined && u !== b) { await send(name, u, id, await pack('n', mine), e.file); await mark(name, u); } else { if (mine && !mine.purged) await on.purge(mine); on.got('n', theirs); await db.put('notebooks', theirs); books.set(id, theirs); await mark(name, e.u); changed.add(id); } continue; }
    if (mine && !mine.purged && u !== b) { // changed on both: newest details win, and no page is lost
      const [a, o] = u > e.u ? [mine, theirs] : [theirs, mine], t = Math.max(Date.now(), u + 1, e.u + 1), pages = a.pages.slice();
      o.pages.forEach((p, i) => { if (!pages.includes(p)) { const at = pages.indexOf(o.pages[i - 1]); pages.splice(at < 0 ? pages.length : at + 1, 0, p); } });
      const m = { ...a, pages, at: mine.at, updated: t }; if (on.busy(id)) continue;
      on.got('n', m); await db.put('notebooks', m); books.set(id, m); await send(name, t, id, await pack('n', m), e.file); await mark(name, t); changed.add(id); continue;
    }
    if (mine && mine.purged && u > e.u) { await send(name, u, id, await pack('n', mine), e.file); await mark(name, u); continue; }
    if (on.busy(id)) continue;
    const m = { ...theirs, at: mine ? mine.at : 0 }; delete m.local; on.got('n', m); await db.put('notebooks', m); books.set(id, m); await mark(name, e.u); changed.add(id);
  }
  const gone = (nb) => { const b = books.get(nb); return !!(b && (b.purged || b.local)); };
  const clear = [...far].filter(([n, e]) => /^[pb]-/.test(n) && e.nb && gone(e.nb)); await each(clear, async ([n, e]) => { await drop(e.file); far.delete(n); });

  // 2. pages, stickers and fonts; then the pictures and files they use
  const pages = new Map((await db.all('pages')).map((p) => [p.id, p])), jobs = [];
  for (const k of ['p', 's', 'f']) {
    const have = k === 'p' ? pages : new Map((await db.all(KIND[k])).map((r) => [r.id, r]));
    for (const name of new Set([...[...have.keys()].map((i) => k + '-' + i), ...[...far.keys()].filter((x) => x.startsWith(k + '-'))])) jobs.push([k, name, have]);
  }
  let left = jobs.length; on.progress(left);
  await each(jobs, async ([k, name, have]) => {
    left--; const id = name.slice(2), mine = have.get(id), e = far.get(name), u = mine ? mine.updated || 0 : -1, b = base.get(name), nb = mine && k === 'p' ? mine.nb : '';
    if (k === 'p' && gone(nb || (e && e.nb))) return;
    if (e && mine && e.u === u) { if (b !== u) await mark(name, u); return; }
    if (mine && (!e || e.u === b)) { await send(name, u, nb, await pack(k, mine), e && e.file); await mark(name, u); if (left % 10 === 0) on.progress(left); return; }
    if (k === 'p' && on.busy(e.nb, id)) return;
    const theirs = await fetchRec(k, id, e);
    if (k === 'p' && on.busy(e.nb, id)) return;
    if (k === 'p' && mine && u !== b && JSON.stringify([mine.strokes, mine.items, !!mine.deleted]) !== JSON.stringify([theirs.strokes, theirs.items, !!theirs.deleted])) {
      // the same page was changed on two devices: keep both, one after the other
      const t = Date.now(), copy = { ...mine, id: db.uid(), updated: t }, book = await db.get('notebooks', mine.nb);
      if (!mine.deleted && book && book.pages) { const at = book.pages.indexOf(id), list = book.pages.slice(); list.splice(at + 1, 0, copy.id); await db.put('pages', copy); pages.set(copy.id, copy); await db.put('notebooks', { ...book, pages: list, updated: t }); both++; more = true; }
    } else if (k !== 'p' && mine && u > e.u) { await send(name, u, '', await pack(k, mine), e.file); await mark(name, u); return; }
    on.got(k, theirs); await db.put(KIND[k], theirs); have.set(id, theirs); await mark(name, e.u); changed.add(k === 'p' ? theirs.nb : KIND[k]); on.progress(left);
  });
  const need = new Map(); // picture or file -> the notebook it belongs to
  for (const p of pages.values()) if (!gone(p.nb) && !p.deleted) for (const id of [p.bg, p.pdf && p.pdf.id, ...p.items.filter((i) => i.type === 'image').map((i) => i.src)]) if (id) need.set(id, p.nb);
  for (const s of await db.all('stickers')) if (!s.gone && s.blob) need.set(s.blob, '');
  const kept = new Set(await db.keys('blobs')), moves = [...need].filter(([id]) => kept.has(id) !== far.has('b-' + id)); left = moves.length; if (left) on.progress(left);
  await each(moves, async ([id, nb]) => {
    const name = 'b-' + id, e = far.get(name);
    if (e) { await db.put('blobs', await fetchRec('b', id, e)); changed.add(nb || 'stickers'); } else { const r = await db.get('blobs', id); if (r) await send(name, r.updated || 1, nb, await pack('b', r)); }
    on.progress(--left);
  });
  ls.setItem('driveLast', Date.now());
  return { changed, both, again: more };
}
