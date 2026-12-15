// Turns handwriting into text. Uses the browser's own reader where there is one,
// otherwise Google's handwriting service, which needs internet.
export const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['de', 'Deutsch'], ['fr', 'Français'], ['es', 'Español'], ['it', 'Italiano']];
const URL_ = 'https://inputtools.google.com/request?itc=en-t-i0-handwrit&app=fernleaf';
// ink: [{ p: [x, y, pressure, ...], at: [ms, ...] }], split into the lines they were written on
export function lines(ink) {
  const out = [];
  for (const s of ink) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (let i = 0; i < s.p.length; i += 3) { a = Math.min(a, s.p[i]); c = Math.max(c, s.p[i]); b = Math.min(b, s.p[i + 1]); d = Math.max(d, s.p[i + 1]); }
    const l = out[out.length - 1], h = l && l.d - l.b;
    if (l && h > 12 && b > l.d - h * 0.2 && a < l.a + (l.c - l.a) * 0.6 && (l.c - l.a) > h * 0.8) out.push({ a, b, c, d, ink: [s] });
    else if (l) { l.a = Math.min(l.a, a); l.b = Math.min(l.b, b); l.c = Math.max(l.c, c); l.d = Math.max(l.d, d); l.ink.push(s); }
    else out.push({ a, b, c, d, ink: [s] });
  }
  return out;
}
const native = {};
async function local(l, lang) {
  if (!navigator.createHandwritingRecognizer) return null;
  try {
    native[lang] = native[lang] || await navigator.createHandwritingRecognizer({ languages: [lang] });
    const d = native[lang].startDrawing({ recognitionType: 'text', alternatives: 0 });
    for (const s of l.ink) { const k = new window.HandwritingStroke(); s.at.forEach((t, i) => k.addPoint({ x: s.p[i * 3], y: s.p[i * 3 + 1], t })); d.addStroke(k); }
    const r = await d.getPrediction(); return r && r[0] ? r[0].text : null;
  } catch (e) { return null; }
}
async function online(l, lang, before) {
  const ink = l.ink.map((s) => { const x = [], y = [], t = []; s.at.forEach((m, i) => { x.push(Math.round(s.p[i * 3] - l.a + 10)); y.push(Math.round(s.p[i * 3 + 1] - l.b + 10)); t.push(Math.round(m)); }); return [x, y, t]; });
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 9000);
  try {
    const r = await fetch(URL_, { method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_version: 0.4, api_level: '537.36', device: '5.0 (Web)', input_type: 0, options: 'enable_pre_space', requests: [{ writing_guide: { writing_area_width: Math.round(l.c - l.a + 20), writing_area_height: Math.round(l.d - l.b + 20) }, pre_context: before.slice(-20), max_num_results: 1, max_completions: 0, language: lang, ink }] }) });
    const d = await r.json();
    if (d[0] !== 'SUCCESS') throw new Error(d[0]);
    return (d[1][0][1][0] || '').trim();
  } finally { clearTimeout(timer); }
}
export async function read(ink, lang, before = '') {
  const out = [];
  for (const l of lines(ink)) { let t = await local(l, lang); if (t === null) t = await online(l, lang, before); if (t) { out.push(t); before = t; } }
  return out.join('\n');
}
