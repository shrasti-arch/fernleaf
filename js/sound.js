// Pen sounds, the calm way: a deep soft noise with a whisper of paper on top and a little room around it.
// They are made live, so they follow the speed of the hand and fade in and out like breath.
const S = { // low: how much of the deep sound, lp: how dark it is, air: how much paper, bp: where the paper sits
  pen: { low: 0.36, lp: 1000, air: 0.34, bp: 1900 }, pencil: { low: 0.3, lp: 950, air: 0.5, bp: 2300 }, marker: { low: 0.5, lp: 900, air: 0.26, bp: 1400 }, round: { low: 0.45, lp: 900, air: 0.28, bp: 1500 },
  highlighter: { low: 0.5, lp: 800, air: 0.22, bp: 1500 }, brush: { low: 0.85, lp: 620, air: 0.1, bp: 1900 }, eraser: { low: 0.55, lp: 800, air: 0.3, bp: 1200 } };
let ac, low, deep, paper, air, voice, cur;
export let on = localStorage.getItem('sound') !== 'off';
export const setOn = (v) => { on = v; localStorage.setItem('sound', v ? 'on' : 'off'); if (!v) level(0); };
function noise(make) { // a long loop whose end melts into its start, so it never clicks
  const n = ac.sampleRate * 5, x = ac.sampleRate, d = make(n + x), b = ac.createBuffer(1, n, ac.sampleRate), o = b.getChannelData(0);
  for (let i = 0; i < n; i++) o[i] = d[i]; for (let i = 0; i < x; i++) { const k = i / x; o[i] = d[i] * Math.sqrt(k) + d[n + i] * Math.sqrt(1 - k); }
  const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s;
}
export function start(tool) {
  cur = tool;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!on || !AC || !S[tool]) return;
  if (!ac) {
    ac = new AC({ latencyHint: 'interactive' });
    const out = ac.createGain(), warm = ac.createBiquadFilter(); out.gain.value = 0.6; warm.type = 'lowpass'; warm.frequency.value = 3400; warm.Q.value = 0.4; warm.connect(out); out.connect(ac.destination);
    const len = Math.round(ac.sampleRate * 1.1), room = ac.createBuffer(2, len, ac.sampleRate), echo = ac.createConvolver(), wet = ac.createGain();
    for (let c = 0; c < 2; c++) { const d = room.getChannelData(c); let l = 0; for (let i = 0; i < len; i++) { l += ((Math.random() * 2 - 1) - l) * 0.35; d[i] = l * Math.pow(1 - i / len, 3); } }
    echo.buffer = room; wet.gain.value = 0.22; echo.connect(wet); wet.connect(warm);
    voice = ac.createGain(); voice.gain.value = 0; voice.connect(warm); voice.connect(echo);
    low = ac.createBiquadFilter(); low.type = 'lowpass'; low.Q.value = 0.5; deep = ac.createGain(); low.connect(deep); deep.connect(voice);
    paper = ac.createBiquadFilter(); paper.type = 'bandpass'; paper.Q.value = 0.6; air = ac.createGain(); paper.connect(air); air.connect(voice);
    noise((n) => { const d = new Float32Array(n); let l = 0; for (let i = 0; i < n; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } return d; }).connect(low);
    noise((n) => { const d = new Float32Array(n); let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; a = 0.99765 * a + w * 0.099; b = 0.963 * b + w * 0.2965; c = 0.57 * c + w * 1.0527; d[i] = (a + b + c + w * 0.1848) * 0.16; } return d; }).connect(paper);
  }
  if (ac.state !== 'running') ac.resume();
  const s = S[tool], t = ac.currentTime;
  low.frequency.setTargetAtTime(s.lp, t, 0.06); paper.frequency.setTargetAtTime(s.bp, t, 0.06); deep.gain.setTargetAtTime(s.low, t, 0.06); air.gain.setTargetAtTime(s.air, t, 0.06);
}
export function level(v) {
  const s = S[cur]; if (!ac || !s) return;
  const a = on ? v : 0, t = ac.currentTime;
  voice.gain.setTargetAtTime(Math.pow(a, 0.6) * 0.75, t, a ? 0.06 : 0.14); // slow to arrive, slower to leave: no scratch at each letter
  if (a) low.frequency.setTargetAtTime(s.lp * (0.8 + 0.4 * a), t, 0.12);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && ac) { level(0); ac.suspend(); } });
