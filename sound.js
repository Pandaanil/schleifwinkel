// Silence means on target. Off target, every sound gets stronger with the error; high means
// too steep, low too shallow. The person picks the sound and its volume.
export const SOUNDS = { pluck: 'Zupfen', wood: 'Holz', warm: 'Warm', water: 'Rauschen' };
const FULL_AT = 4; // degrees outside the tolerance
const PATIENCE = 0.4; // s; a shorter wobble stays silent

/** 0 within the tolerance, 1 from FULL_AT on. */
export const strength = (outside) => Math.min(1, Math.abs(outside) / FULL_AT);
/** Seconds between two notes of the struck sounds. */
export const interval = (kind, outside) => (kind === 'wood' ? 0.75 - 0.55 * strength(outside) : 1.1 - 0.7 * strength(outside));

let ctx, master, voices, kind = 'pluck', volume = 0.6, since = null, next = 0, preview = null;

const loudOf = (v) => v * v; // the ear hears volume roughly like this
export function setSound(newKind, newVolume) {
  if (newKind !== kind) next = 0;
  kind = newKind in SOUNDS ? newKind : 'pluck'; volume = newVolume;
  master?.gain.setTargetAtTime(loudOf(volume), ctx.currentTime, 0.03);
}

/** Browsers only allow sound after a tap, so call this from one. */
export function startSound() {
  try {
    if (!ctx) {
      ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = loudOf(volume); master.connect(ctx.destination);
      voices = { warm: warm(), water: water() };
    }
    ctx.resume();
  } catch { ctx = null; }
}

const gainTo = (out, value = 0) => { const g = ctx.createGain(); g.gain.value = value; g.connect(out); return g; };
function filter(type, hz, q, out) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; f.connect(out); return f; }

/** Two soft tones a fifth apart, with the sharp overtones filtered off. */
function warm() {
  const g = gainTo(master), f = filter('lowpass', 700, 0.5, g);
  const osc = [1, 1.5].map((ratio) => { const o = ctx.createOscillator(); o.type = 'triangle'; o.connect(f); o.start(); return [o, ratio]; });
  return { gain: g.gain, level: 0.2, pitch: (high, t) => osc.forEach(([o, r]) => o.frequency.setTargetAtTime((high ? 330 : 208) * r, t, 0.05)) };
}
/** Like water from a tap: noise around a high or a low centre. */
function water() {
  const g = gainTo(master), f = filter('bandpass', 900, 0.8, g), n = ctx.createBufferSource();
  n.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); n.loop = true;
  const d = n.buffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  n.connect(f); n.start();
  return { gain: g.gain, level: 0.7, pitch: (high, t) => f.frequency.setTargetAtTime(high ? 2200 : 480, t, 0.08) };
}
/** One struck note: a few partials that die away at their own pace. */
function strike(t, partials) {
  for (const [hz, level, decay] of partials) {
    const o = ctx.createOscillator(), g = gainTo(master);
    o.frequency.value = hz; o.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.start(t); o.stop(t + decay + 0.02);
  }
}
const pluck = (hz, v) => [[hz, 0.55 * v, 0.7], [hz * 2, 0.16 * v, 0.35], [hz * 3, 0.06 * v, 0.18]];
const wood = (hz, v) => [[hz, 0.8 * v, 0.09], [hz * 2.7, 0.25 * v, 0.04]];

/** outside: signed degrees beyond the tolerance, 0 for silence. Call it with every new angle. */
export function tone(outside) { if (!preview) play(outside); }

function play(outside) {
  if (!ctx) return;
  const t = ctx.currentTime, s = strength(outside), high = outside > 0;
  if (!outside) { since = null; next = 0; } else since ??= t;
  for (const [name, v] of Object.entries(voices)) {
    const on = outside && name === kind;
    if (on) v.pitch(high, t);
    v.gain.setTargetAtTime(on ? v.level * s : 0, t, on ? 0.35 : 0.06);
  }
  if (!outside || kind in voices || t - since < PATIENCE || t < next) return;
  next = t + interval(kind, outside);
  const v = 0.35 + 0.65 * s;
  strike(t, kind === 'wood' ? wood(high ? 1150 : 620, v) : pluck(high ? 587 : 330, v));
}

/** Plays the picked sound as if the blade slowly went too steep, then too shallow. */
export function tryOut() {
  startSound(); if (!ctx) return;
  clearInterval(preview);
  const from = ctx.currentTime, wave = (x) => Math.max(0, Math.sin(Math.PI * x)) * FULL_AT;
  preview = setInterval(() => {
    const t = ctx.currentTime - from;
    if (t >= 5.5) stopTry(); else play(t < 2.5 ? wave(t / 2.5) : t < 3 ? 0 : -wave((t - 3) / 2.5));
  }, 30);
}
export function stopTry() { if (!preview) return; clearInterval(preview); preview = null; play(0); }

const notes = (list) => { if (ctx) list.forEach((hz, i) => strike(ctx.currentTime + i * 0.16, pluck(hz, 0.6))); };
/** The app has noticed the other side. */
export const chime = () => notes([660, 880]);
/** Both sides have had the same time on target. */
export const even = () => notes([523, 659, 784]);
/** The sensor is gone. Without this, the silence would sound like a perfect angle. */
export const alarm = () => notes([440, 330, 247]);
