import * as db from './db.js';
// Fonts added from Google are saved on the device, so they work offline and in PDFs.
const spec = (n) => { const [name, w] = n.split(':'); return 'family=' + encodeURIComponent(name).replace(/%20/g, '+') + (w ? ':wght@' + w : ''); };
const css = async (n, text) => { const r = await fetch('https://fonts.googleapis.com/css2?' + spec(n) + (text ? '&text=' + encodeURIComponent(text) : '') + '&display=swap'); if (!r.ok) throw new Error('That font could not be loaded.'); return r.text(); };
const faces = (t) => [...t.matchAll(/(?:\/\*\s*([\w-]+)\s*\*\/\s*)?@font-face\s*{([^}]+)}/g)].map((m) => ({ set: m[1] || '', url: (m[2].match(/url\(([^)]+)\)/) || [])[1], range: (m[2].match(/unicode-range:\s*([^;]+)/) || [])[1] }));
const use = async (name, f) => { const x = new FontFace(name, f.data, f.range ? { unicodeRange: f.range } : {}); await x.load(); document.fonts.add(x); };
let mine = [];
export const added = () => mine.map((f) => f.name);
export async function start() { mine = (await db.all('fonts')).filter((f) => !f.gone).sort((a, b) => a.name.localeCompare(b.name)); await Promise.all(mine.flatMap((f) => f.faces.map((x) => use(f.name, x).catch(() => {})))); }
let names;
export const google = async () => names || (names = await (await fetch('fonts/google.json')).json());
export async function add(full) {
  const name = full.split(':')[0];
  let list; try { list = faces(await css(full)); } catch (e) { throw new Error('You need internet to add a new font. Please try again when you are online.'); }
  const keep = list.filter((f) => !f.set || /^(latin|latin-ext|devanagari)$/.test(f.set));
  const got = await Promise.all((keep.length ? keep : list).map(async (f) => ({ range: f.range, data: await (await fetch(f.url)).arrayBuffer() })));
  await Promise.all(got.map((f) => use(name, f)));
  const rec = { id: name, name, faces: got, updated: Date.now() };
  await db.put('fonts', rec); mine = mine.filter((f) => f.name !== name).concat(rec).sort((a, b) => a.name.localeCompare(b.name));
  return name;
}
export async function forget(name) { await db.put('fonts', { id: name, name, gone: true, updated: Date.now() }); mine = mine.filter((f) => f.name !== name); }
// a tiny download with only the letters of the name, to show each font in its own style
const seen = new Map();
export function preview(full) {
  if (!seen.has(full)) seen.set(full, (async () => { const n = full.split(':')[0], f = faces(await css(full, n))[0], x = new FontFace('pv ' + n, 'url(' + f.url + ')'); await x.load(); document.fonts.add(x); return 'pv ' + n; })().catch(() => { seen.delete(full); return ''; }));
  return seen.get(full);
}
