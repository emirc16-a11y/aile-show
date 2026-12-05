// Selbst erzeugte Sounds per Web Audio. Keine Dateien, keine fremden Jingles.
let ctx = null;
let vol = 0.6;

export function setVolume(level) { vol = level === 'aus' ? 0 : level === 'leise' ? 0.25 : 0.6; }

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Nach erster Nutzer-Interaktion freischalten (Browser-Regel)
export function unlock() { const c = ac(); if (c) { const b = c.createBuffer(1, 1, 22050); const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } }

function tone(freq, start, dur, type, gain, slideTo) {
  const c = ac();
  if (!c || vol === 0) return;
  const t0 = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  const v = (gain || 0.3) * vol;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(v, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(c.destination);
  o.start(t0); o.stop(t0 + dur + 0.05);
}

function noise(start, dur, gain, hp) {
  const c = ac();
  if (!c || vol === 0) return;
  const t0 = c.currentTime + start;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'highpass'; f.frequency.value = hp || 800;
  const g = c.createGain();
  g.gain.value = (gain || 0.2) * vol;
  s.connect(f); f.connect(g); g.connect(c.destination);
  s.start(t0);
}

const S = {
  ding() { tone(1046, 0, 0.5, 'sine', 0.35); tone(1568, 0.08, 0.6, 'sine', 0.25); },
  buzz() { tone(110, 0, 0.55, 'sawtooth', 0.22); tone(116, 0, 0.55, 'square', 0.12); },
  tick() { tone(1800, 0, 0.05, 'square', 0.12); },
  pop() { tone(600, 0, 0.12, 'triangle', 0.3, 900); },
  start() { tone(523, 0, 0.12, 'triangle', 0.3); tone(784, 0.1, 0.2, 'triangle', 0.3); },
  join() { tone(659, 0, 0.12, 'sine', 0.3); tone(988, 0.1, 0.25, 'sine', 0.3); },
  whoosh() { noise(0, 0.35, 0.12, 1200); tone(300, 0, 0.35, 'sine', 0.08, 900); },
  drum() {
    for (let i = 0; i < 18; i++) noise(i * 0.055, 0.06, 0.16 + i * 0.008, 300);
    tone(90, 18 * 0.055, 0.4, 'sine', 0.5); noise(18 * 0.055, 0.3, 0.25, 2500);
  },
  jingle() {
    const n = [523, 659, 784, 1046, 784, 1046, 1318];
    const d = [0, 0.14, 0.28, 0.42, 0.62, 0.76, 0.95];
    n.forEach((f, i) => { tone(f, d[i], i === n.length - 1 ? 0.9 : 0.18, 'triangle', 0.28); tone(f / 2, d[i], 0.2, 'sine', 0.12); });
  },
};

export function play(name) { try { if (S[name]) S[name](); } catch (e) { /* kein Audio */ } }
