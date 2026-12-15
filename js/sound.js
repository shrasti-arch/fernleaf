// Pen sounds are made live from filtered noise, so they follow the speed of the hand.
const S = { pen: ['bandpass', 4200, 1.1, 0.10], pencil: ['bandpass', 2600, 0.6, 0.34], marker: ['bandpass', 850, 1.0, 0.26], round: ['bandpass', 1150, 1.3, 0.24], highlighter: ['bandpass', 1300, 0.8, 0.16], brush: ['lowpass', 520, 0.5, 0.30], eraser: ['lowpass', 1100, 0.6, 0.26] };
let ac, filter, gain, osc, oscGain, cur;
export let on = localStorage.getItem('sound') !== 'off';
export const setOn = (v) => { on = v; localStorage.setItem('sound', v ? 'on' : 'off'); if (!v) level(0); };
export function start(tool) {
  cur = tool;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!on || !AC || !S[tool]) return;
  if (!ac) {
    ac = new AC({ latencyHint: 'interactive' });
    const n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    let g = 1;
    for (let i = 0; i < n; i++) { if (i % 220 === 0) g = 0.35 + Math.random() * 0.65; d[i] = (Math.random() * 2 - 1) * g; }
    const src = ac.createBufferSource(); src.buffer = b; src.loop = true;
    filter = ac.createBiquadFilter(); gain = ac.createGain(); gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(ac.destination); src.start();
    osc = ac.createOscillator(); oscGain = ac.createGain(); oscGain.gain.value = 0; osc.frequency.value = 1500;
    osc.connect(oscGain); oscGain.connect(ac.destination); osc.start();
  }
  if (ac.state !== 'running') ac.resume();
  const s = S[tool];
  filter.type = s[0]; filter.frequency.value = s[1]; filter.Q.value = s[2];
}
export function level(v) {
  const s = S[cur];
  if (!ac || !s) return;
  const a = on ? v : 0, t = ac.currentTime;
  gain.gain.setTargetAtTime(a * s[3], t, a ? 0.025 : 0.05);
  filter.frequency.setTargetAtTime(s[1] * (0.8 + 0.5 * a), t, 0.04);
  oscGain.gain.setTargetAtTime((cur === 'marker' || cur === 'round') && a > 0.45 ? (cur === 'round' ? 0.0035 : 0.005) * a : 0, t, 0.04);
  osc.frequency.setTargetAtTime((cur === 'round' ? 1750 : 1300) + 500 * a, t, 0.05);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && ac) { level(0); ac.suspend(); } });
