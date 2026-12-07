#!/usr/bin/env node
// Generates the TV scene sounds as small 16-bit PCM WAV files in public/sounds/.
// Everything is synthesized here, so there is nothing to license and nothing external to host.
// Run: node scripts/generate-sounds.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SR = 22050;
const TAU = Math.PI * 2;

// Deterministic pseudo-random so regenerating gives the same files.
let seed = 0x5eed;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

const buf = (dur) => new Float32Array(Math.round(dur * SR));

/** Mix fn(t) (t in seconds, 0..dur) into b starting at `at` seconds. */
function add(b, at, dur, fn, gain = 1) {
  const s0 = Math.round(at * SR);
  const n = Math.round(dur * SR);
  for (let i = 0; i < n && s0 + i < b.length; i++) {
    b[s0 + i] += fn(i / SR) * gain;
  }
}

const sine = (f) => (t) => Math.sin(TAU * f * t);
/** Sum of harmonics: weights[k] is the gain of (k+1)*f. */
const harm = (f, weights) => (t) => weights.reduce((s, w, k) => s + w * Math.sin(TAU * f * (k + 1) * t), 0);
/** Frequency ramp from f0 to f1 over dur. */
const chirp = (f0, f1, dur) => (t) => Math.sin(TAU * (f0 * t + ((f1 - f0) * t * t) / (2 * dur)));
const vib = (f, depth, rate) => (t) => Math.sin(TAU * f * t + depth * Math.sin(TAU * rate * t));

/** Attack/release envelope (seconds). */
const ar = (dur, a, r) => (t) => Math.min(1, t / a, Math.max(0, (dur - t) / r));
const expDec = (tau) => (t) => Math.exp(-t / tau);

function noiseBurst(b, at, dur, gain, tau) {
  let lp = 0;
  add(b, at, dur, (t) => {
    lp = lp * 0.82 + (rnd() * 2 - 1) * 0.18; // one-pole lowpass
    return lp * Math.exp(-t / tau);
  }, gain);
}

function writeWav(path, b) {
  let peak = 1e-6;
  for (let i = 0; i < b.length; i++) { const a = Math.abs(b[i]); if (a > peak) peak = a; }
  const scale = 0.86 / peak;
  const data = Buffer.alloc(44 + b.length * 2);
  data.write("RIFF", 0);
  data.writeUInt32LE(36 + b.length * 2, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); // PCM
  data.writeUInt16LE(1, 22); // mono
  data.writeUInt32LE(SR, 24);
  data.writeUInt32LE(SR * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(b.length * 2, 40);
  for (let i = 0; i < b.length; i++) {
    const v = Math.max(-1, Math.min(1, b[i] * scale));
    data.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  writeFileSync(path, data);
  console.log(`${path}  ${(data.length / 1024).toFixed(1)} KB  ${(b.length / SR).toFixed(1)}s`);
}

const NOTE = { C4: 261.63, D3: 146.83, D4: 293.66, E4: 329.63, G4: 392.0, A3: 220.0, C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5, E6: 1318.5 };

// ---------- shared ----------
function heartbeat() {
  const b = buf(4.2);
  const thump = (at, g) => add(b, at, 0.22, (t) => sine(52)(t) * Math.exp(-t / 0.07), g);
  let at = 0;
  for (const gap of [0.8, 0.95, 1.15]) {
    thump(at, 1);
    thump(at + 0.19, 0.55);
    at += gap;
  }
  return b;
}

// ---------- calm ----------
function calmNight() {
  const b = buf(6);
  add(b, 0, 6, (t) => (sine(110)(t) + 0.4 * sine(165)(t)) * (1 + 0.25 * Math.sin(TAU * 0.25 * t)), 0.22);
  for (let c = 0; c < 5; c++) {
    const start = 0.5 + c * 1.05 + rnd() * 0.4;
    for (let p = 0; p < 7; p++) {
      add(b, start + p * 0.055, 0.03, (t) => sine(4200 + rnd() * 300)(t) * ar(0.03, 0.008, 0.02)(t), 0.05);
    }
  }
  return b;
}

function calmDawn() {
  const b = buf(4.5);
  add(b, 0, 4.5, (t) => (sine(NOTE.C4)(t) + 0.8 * sine(NOTE.E4)(t) + 0.7 * sine(NOTE.G4)(t)) * Math.min(1, t / 1.6) * ar(4.5, 1.2, 1.4)(t), 0.16);
  const bird = (at, f) => {
    add(b, at, 0.11, (t) => chirp(f, f * 1.3, 0.11)(t) * ar(0.11, 0.02, 0.06)(t), 0.3);
    add(b, at + 0.15, 0.09, (t) => chirp(f * 1.1, f * 0.9, 0.09)(t) * ar(0.09, 0.02, 0.05)(t), 0.25);
  };
  bird(1.4, 2700);
  bird(2.1, 3100);
  bird(3.0, 2500);
  return b;
}

function calmReveal() {
  const b = buf(3.6);
  const partials = [1, 2.0, 2.94, 3.99, 5.4];
  const weights = [1, 0.55, 0.42, 0.28, 0.15];
  add(b, 0, 3.6, (t) =>
    partials.reduce((s, p, i) => s + weights[i] * Math.sin(TAU * 98 * p * t + 0.4 * Math.sin(TAU * 0.9 * t)), 0) * ar(3.6, 0.006, 0.5)(t) * expDec(1.05)(t), 0.5);
  return b;
}

function calmSafe() {
  const b = buf(3);
  const bell = (at, f, g) => add(b, at, 2, (t) => (sine(f)(t) + 0.3 * sine(f * 2)(t)) * expDec(0.9)(t), g);
  bell(0, NOTE.C5, 0.4);
  bell(0.33, NOTE.E5, 0.36);
  bell(0.66, NOTE.G5, 0.34);
  bell(1.0, NOTE.C6, 0.36);
  return b;
}

function calmWin() {
  const b = buf(5);
  add(b, 0, 5, (t) => (sine(NOTE.C4)(t) + 0.8 * sine(NOTE.E4)(t) + 0.6 * sine(NOTE.G4)(t)) * ar(5, 1.4, 1.6)(t), 0.14);
  const bell = (at, f) => add(b, at, 1.8, (t) => (sine(f)(t) + 0.3 * sine(f * 2)(t)) * expDec(1)(t), 0.34);
  bell(0.9, NOTE.E5);
  bell(1.7, NOTE.G5);
  bell(2.5, NOTE.C6);
  bell(3.3, NOTE.E6);
  return b;
}

// ---------- fun ----------
function funNight() {
  const b = buf(4.2);
  const hoot = (at, f) => {
    add(b, at, 0.22, (t) => vib(f, 0.6, 9)(t) * ar(0.22, 0.05, 0.12)(t), 0.5);
    add(b, at + 0.26, 0.34, (t) => vib(f * 0.89, 0.6, 9)(t) * ar(0.34, 0.05, 0.2)(t), 0.45);
  };
  hoot(0.3, 392);
  hoot(1.5, 349);
  add(b, 2.5, 1.3, (t) => vib(0, 0, 0)(t) * 0 + chirp(1250, 280, 1.3)(t) * (1 + 0.15 * Math.sin(TAU * 6 * t)) * ar(1.3, 0.15, 0.5)(t), 0.32);
  return b;
}

function funDawn() {
  const b = buf(2.8);
  const raspy = [1, 0.5, 0.34, 0.2, 0.12];
  const caw = (at, dur, f0, f1) =>
    add(b, at, dur, (t) => harm(f0 + ((f1 - f0) * t) / dur, raspy)(t) * (1 + 0.25 * Math.sin(TAU * 14 * t)) * ar(dur, 0.02, 0.09)(t), 0.42);
  caw(0.05, 0.16, 640, 720);
  caw(0.26, 0.16, 700, 780);
  caw(0.48, 0.5, 860, 950);
  caw(1.05, 0.95, 560, 380);
  return b;
}

function funReveal() {
  const b = buf(2.6);
  const saw = [1, 0.5, 0.33, 0.25, 0.2, 0.17, 0.14, 0.12];
  add(b, 0, 1.1, (t) => (harm(NOTE.D3, saw)(t) + 0.8 * harm(NOTE.A3, saw)(t) + 0.7 * harm(NOTE.D4, saw)(t)) * ar(1.1, 0.008, 0.4)(t) * expDec(0.55)(t), 0.5);
  add(b, 0, 0.25, (t) => sine(60)(t) * expDec(0.05)(t), 1);
  noiseBurst(b, 0.01, 1.6, 0.5, 0.35);
  return b;
}

function funSafe() {
  const b = buf(2.2);
  const sq = [1, 0.33, 0.2, 0.14];
  const note = (at, dur, f) => add(b, at, dur, (t) => harm(f, sq)(t) * ar(dur, 0.012, 0.1)(t) * expDec(dur * 0.7)(t), 0.4);
  note(0, 0.14, NOTE.C4);
  note(0.14, 0.14, NOTE.E4);
  note(0.28, 0.14, NOTE.G4);
  note(0.42, 0.9, NOTE.C5);
  add(b, 1.1, 0.6, (t) => chirp(3000, 5200, 0.6)(t) * ar(0.6, 0.05, 0.3)(t), 0.12);
  return b;
}

function funWin() {
  const b = buf(4.6);
  const saw = [1, 0.45, 0.3, 0.22, 0.16];
  const note = (at, dur, f) => add(b, at, dur, (t) => harm(f, saw)(t) * ar(dur, 0.015, 0.12)(t) * expDec(dur * 0.8)(t), 0.42);
  note(0, 0.18, NOTE.C4);
  note(0.18, 0.18, NOTE.E4);
  note(0.36, 0.18, NOTE.G4);
  note(0.54, 0.55, NOTE.C5);
  note(1.15, 0.18, NOTE.G4);
  note(1.35, 0.85, NOTE.C5);
  note(2.3, 0.18, NOTE.C5);
  note(2.48, 0.18, NOTE.E5);
  note(2.66, 0.18, NOTE.G5);
  note(2.84, 1.1, NOTE.C6);
  noiseBurst(b, 3.5, 0.7, 0.25, 0.2);
  return b;
}

const out = join(process.cwd(), "public", "sounds");
mkdirSync(join(out, "calm"), { recursive: true });
mkdirSync(join(out, "fun"), { recursive: true });
writeWav(join(out, "heartbeat.wav"), heartbeat());
for (const [style, fns] of [["calm", { night: calmNight, dawn: calmDawn, reveal: calmReveal, safe: calmSafe, win: calmWin }], ["fun", { night: funNight, dawn: funDawn, reveal: funReveal, safe: funSafe, win: funWin }]]) {
  for (const [name, fn] of Object.entries(fns)) writeWav(join(out, style, `${name}.wav`), fn());
}
