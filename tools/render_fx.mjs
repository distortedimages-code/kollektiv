// 0.7.0: the FX chain (WARP, BITS, GLITCH, DIRT) and SPREAD through web/kollektiv.wasm: levels, NaNs, CPU, WAVs,
// WARP's latency, SPREAD's mono sum.
import fs from 'fs';
import path from 'path';
import { load, render } from './render_test.mjs';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const SR = 44100, spb = SR * 60 / 120 / 4;
const x = await load();
function wav(file, L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4); }
  fs.writeFileSync(file, b);
}
const FX = { W_SRC: 0, W_ALGO: 1, W_TIMB: 2, W_DRVA: 3, W_DRVB: 4, W_PITCH: 5, W_MIX: 6, W_HEAR: 7,
  B_CLOCK: 8, B_BITS: 9, B_MASK: 10, B_SHAPE: 11, B_BATT: 12, B_BAND: 13, B_MIX: 14,
  G_CHANCE: 16, G_SIZE: 17, G_BEND: 18, G_DROP: 19, G_MIX: 20,
  D_MODEL: 24, D_DRIVE: 25, D_BIAS: 26, D_SAG: 27, D_TONE: 28, D_LOWS: 29, D_MIX: 30, D_LEVEL: 31 };
const mid = (i, n) => (i + 0.5) / n;
const bass = [33, 33, 45, 33, 36, 33, 40, 43];
function run(name, setup, opts = {}) {
  x.kv_init(SR, 0);
  x.kv_set_scale(0xFFF);
  x.kv_set_machine(0, opts.m ?? 3);
  if (opts.kp) opts.kp.forEach((v, i) => x.kv_set_kp(0, i, v));
  if (opts.second) { x.kv_set_machine(1, opts.second.m); (opts.second.kp || []).forEach((v, i) => x.kv_set_kp(1, i, v)); }
  setup && setup();
  x.kv_transport(1);
  const r = render(x, opts.sec ?? 4, i => {
    x.kv_set_pos(i / spb);
    const s = Math.floor(i / spb), prev = Math.floor((i - 128) / spb);
    if (i === 0 || s !== prev) {
      if (opts.sine) { if (s === 0) x.kv_note_on(0, opts.sine, 0.8, 30, 0); }
      else if (s % 2 === 0) x.kv_note_on(0, (opts.notes || bass)[(s / 2) % 8], 0.9, spb / SR * 1.5, 0);
      if (opts.second && s % 4 === 0) x.kv_note_on(1, opts.second.note ?? 60, 0.9, spb / SR * 3, 0);
    }
  });
  if (!opts.quiet) console.log(name.padEnd(22), 'peak', r.pk.toFixed(3), 'rms', r.rms.toFixed(4), 'NaN', r.bad, 'cpu', (r.cpu * 100).toFixed(1) + '%');
  wav(path.join(ROOT, 'build/test', 'FX_' + name + '.wav'), r.L, r.R);
  return r;
}
const fx = o => () => { for (const [k, v] of Object.entries(o)) x.kv_set_fx(0, FX[k], v); };
run('DRY_TAURUS');
const MODELS = ['TRANS', 'GERM', 'DIODE', 'TUBE', 'FOLD', 'RECT', 'XOVER', 'BLOWN'];
MODELS.forEach((n, i) => run('DIRT_' + n, fx({ D_MODEL: mid(i + 1, 9), D_DRIVE: 0.7 })));
run('DIRT_TRANS_SAG_BIAS', fx({ D_MODEL: mid(1, 9), D_DRIVE: 0.8, D_SAG: 0.8, D_BIAS: 0.8 }));
run('DIRT_GERM_STARVED', fx({ D_MODEL: mid(2, 9), D_DRIVE: 0.6, D_BIAS: 0.95 }));
run('BITS_CLOCK_MASK', fx({ B_CLOCK: mid(5, 11), B_BITS: 0.6, B_MASK: mid(4, 12) }));
run('BITS_BATTERY', fx({ B_BATT: 0.9, B_BITS: 0.3 }));
run('GLITCH', fx({ G_CHANCE: 0.6, G_SIZE: mid(2, 6), G_BEND: 0.8, G_DROP: 0.5 }));
// WARP: TAURUS crossed with HEX·BD (track 2), and with the oscillator
const mu = [0, 0, 0, 0, 0, 0.4, 0.6, 0, 0, 0];      // (MUTANT: a plain sine)
run('WARP_RING_T2', fx({ W_SRC: mid(5, 12), W_ALGO: 0.45, W_TIMB: 0.5 }), { second: { m: 7 } });
run('WARP_OSC_FOLD', fx({ W_SRC: mid(1, 12), W_ALGO: 0.2, W_TIMB: 0.7 }));
// WARP's latency: XFADE at TIMBRE 0 (the carrier alone) against the dry
{
  const dry = run('LAT_DRY', null, { quiet: true, sec: 1 });
  const wet = run('LAT_WET', fx({ W_SRC: mid(5, 12), W_ALGO: 0, W_TIMB: 0, W_DRVA: 0.35 }), { quiet: true, sec: 1, second: { m: 3 } });
  let best = 0, bl = 0;
  for (let lag = 0; lag < 40; lag++) { let c = 0, e = 0; for (let i = 2000; i < 40000; i++) { c += dry.L[i] * wet.L[i + lag]; e += wet.L[i + lag] ** 2; } const r = c / Math.sqrt(e + 1e-12); if (r > best) { best = r; bl = lag; } }
  console.log('WARP latency (samples):', bl);
}
// DIRT: what folds back. A 2637 Hz sine (E7) through TRANS hard: the energy that is not on its harmonics
{
  const r = run('ALIAS_SINE', fx({ D_MODEL: mid(1, 9), D_DRIVE: 0.9, D_LOWS: 0 }), { m: 4, kp: mu, sine: 100, sec: 1.2 });
  // a DFT on 16384 samples (Hann)
  const N = 16384, o = 20000, f0 = 440 * Math.pow(2, (100 - 69) / 12);
  let harm = 0, other = 0;
  for (let b = 4; b < N / 2; b += 1) {
    let re = 0, im = 0;
    if (b % 4) continue;          // (every 4th bin: enough)
    for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N), v = r.L[o + i] * w; re += v * Math.cos(2 * Math.PI * b * i / N); im -= v * Math.sin(2 * Math.PI * b * i / N); }
    const p = re * re + im * im, f = b * SR / N, k = f / f0, near = Math.abs(k - Math.round(k)) * f0 < 60;
    if (near) harm += p; else other += p;
  }
  console.log('DIRT TRANS on', f0.toFixed(0), 'Hz: off-harmonic energy', (10 * Math.log10(other / harm)).toFixed(1), 'dB');
}
// SPREAD: on a JUNO-less mono track, L+R the same with or without it
{
  const flat = () => { x.kv_set_g(15, 0); x.kv_set_g(27, 0); x.kv_set_g(26, 0); };   // (the master's comp, limiter, clip off: they hear L and R)
  const a = run('SPREAD_OFF', flat, { quiet: true, sec: 2 });
  const b = run('SPREAD_ON', () => { flat(); x.kv_set_st(0, 11, 1); }, { quiet: true, sec: 2 });
  console.log('rms', a.rms.toFixed(4), b.rms.toFixed(4));
  let d = 0, e = 0, s = 0;
  for (let i = 0; i < a.L.length; i++) { const ma = a.L[i] + a.R[i], mb = b.L[i] + b.R[i]; d += (ma - mb) ** 2; e += ma * ma; s += (b.L[i] - b.R[i]) ** 2; }
  console.log('SPREAD: mono sum difference', (10 * Math.log10(d / e + 1e-30)).toFixed(1), 'dB; side vs mid', (10 * Math.log10(s / e)).toFixed(1), 'dB');
}
