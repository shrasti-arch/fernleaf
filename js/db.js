// Everything is kept on this device in IndexedDB. Every record carries `updated`,
// and deletions are kept as marks, so a later sync can merge devices safely.
let dbp;
const open = () => dbp || (dbp = new Promise((ok, no) => {
  const r = indexedDB.open('fernleaf', 3);
  r.onupgradeneeded = (e) => {
    const d = r.result;
    if (e.oldVersion < 2) d.createObjectStore('fonts', { keyPath: 'id' });
    if (e.oldVersion < 3) d.createObjectStore('sync', { keyPath: 'id' });
    if (e.oldVersion > 0) return;
    d.createObjectStore('notebooks', { keyPath: 'id' });
    d.createObjectStore('pages', { keyPath: 'id' }).createIndex('nb', 'nb');
    d.createObjectStore('blobs', { keyPath: 'id' });
    d.createObjectStore('stickers', { keyPath: 'id' });
  };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); location.reload(); }; ok(r.result); };
  r.onblocked = () => no(new Error('Close other Fernleaf windows, then open it again.'));
  r.onerror = () => no(r.error);
}));
const run = async (store, mode, fn) => {
  const d = await open();
  return new Promise((ok, no) => {
    const t = d.transaction(store, mode), q = fn(t.objectStore(store));
    t.oncomplete = () => ok(q && q.result);
    t.onerror = t.onabort = () => no(t.error || new Error('Storage problem'));
  });
};
export const get = (s, id) => run(s, 'readonly', (o) => o.get(id));
export const all = (s) => run(s, 'readonly', (o) => o.getAll());
export const put = (s, v) => run(s, 'readwrite', (o) => o.put(v));
export const del = (s, id) => run(s, 'readwrite', (o) => o.delete(id));
export const keys = (s) => run(s, 'readonly', (o) => o.getAllKeys());
export const clear = (s) => run(s, 'readwrite', (o) => o.clear());
export const pagesOf = (nb) => run('pages', 'readonly', (o) => o.index('nb').getAll(nb));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
// Safari can fail to store Blobs in some modes, so bytes are stored with their type.
export const putBlob = async (blob, id = uid()) => { await put('blobs', { id, type: blob.type, data: await blob.arrayBuffer(), updated: Date.now() }); return id; };
export const getBlob = async (id) => { const b = await get('blobs', id); return b ? new Blob([b.data], { type: b.type }) : null; };
const urls = new Map();
export const blobUrl = async (id) => {
  if (!urls.has(id)) { const b = await getBlob(id); if (!b) return ''; urls.set(id, URL.createObjectURL(b)); }
  return urls.get(id);
};
