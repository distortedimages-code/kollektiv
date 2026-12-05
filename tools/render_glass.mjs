// 0.15.0: GLASS through web/kollektiv.wasm. Its strings bowed note by note (the pitch against the note's, how
// periodic: the Helmholtz motion settled or not, the level), across its range and its PRESSURE; plucked; the felt
// piano (its stretch, its decay); the organ; each figure (no NaN, the CPU).
//   node tools/render_glass.mjs   (demos: tools/demo_glass.mjs)
import fs from 'fs';
import path from 'path';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const SR = 44100, M = 15;
const { instance } = await WebAssembly.instantiate(fs.readFileSync(path.join(ROOT, 'web/kollektiv.wasm')), { wasi_snapshot_preview1: { fd_close: () => 0, fd_seek: () => 0, fd_write: () => 0 } });
const x = instance.exports;
const { GLASS_DEFAULT: GLASS_BASE } = await import(path.join(ROOT, 'web/src/defs.js'));
const sel = (i, n) => (i + 0.5) / n;
function setup(kp, bpm = 120, mask = 0b101010110101) {
  x.kv_init(SR, 0);
  x.kv_set_g(15, 0); x.kv_set_g(27, 0); x.kv_set_g(26, 0);
  x.kv_set_scale(mask);
  x.kv_set_machine(0, M);
  kp.forEach((v, i) => x.kv_set_kp(0, i, v));
  x.kv_set_g(0, bpm);
}
function render(sec, ev) {
  const N = Math.round(sec * SR), L = new Float32Array(N), R = new Float32Array(N);
  const t0 = performance.now();
  for (let i = 0; i < N; i += 128) { ev && ev(i); const n = Math.min(128, N - i); x.kv_process(n);
    L.set(new Float32Array(x.memory.buffer, x.kv_out_l(), n), i); R.set(new Float32Array(x.memory.buffer, x.kv_out_r(), n), i); }
  let pk = 0, ss = 0, bad = 0;
  for (let i = 0; i < N; i++) { const a = Math.abs(L[i]); if (!(a < 1e9)) bad++; pk = Math.max(pk, a); ss += L[i] * L[i]; }
  return { L, R, pk, rms: Math.sqrt(ss / N), bad, cpu: (performance.now() - t0) / 1000 / sec };
}
// the pitch (autocorrelation near the note's period), how periodic (its normalised peak)
function pitch(sig, a, b, f) {
  const P = SR / f, seg = sig.subarray(a, b), N = seg.length - Math.ceil(P * 1.2) - 2;
  let best = -2, lag = 0;
  const lo = Math.floor(P * 0.85), hi = Math.ceil(P * 1.15);
  const r = l => { let s = 0, e1 = 0, e2 = 0; for (let i = 0; i < N; i++) { s += seg[i] * seg[i + l]; e1 += seg[i] * seg[i]; e2 += seg[i + l] * seg[i + l]; } return s / Math.sqrt(e1 * e2 + 1e-20); };
  const rs = {};
  for (let l = lo; l <= hi; l++) { rs[l] = r(l); if (rs[l] > best) { best = rs[l]; lag = l; } }
  const y0 = rs[lag - 1] ?? r(lag - 1), y2 = rs[lag + 1] ?? r(lag + 1);
  const d = (y0 - y2) / (2 * (y0 - 2 * best + y2) || 1);
  const fl = lag + d;
  return { cents: 1200 * Math.log2((SR / fl) / f), per: best };
}
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function wav(file, L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  const k = pk > 0.89 ? 0.89 / pk : 1;
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(L[i] * k * 32767), 44 + i * 4); b.writeInt16LE(Math.round(R[i] * k * 32767), 46 + i * 4); }
  fs.writeFileSync(file, b);
}
const kpOf = o => { const a = GLASS_BASE.slice(); for (const [k, v] of Object.entries(o)) a[+k] = v; return a; };
const single = (o = {}) => kpOf({ 16: sel(0, 7), 18: sel(0, 6), 19: sel(0, 3), 5: 0, 13: 0, ...o });   // HOLD, AS WRITTEN, one octave, no vibrato, no room
fs.mkdirSync(path.join(ROOT, 'build/test'), { recursive: true });

// 1. bowed, across the range
console.log('-- bowed, one note held (no vibrato): pitch, periodicity, level');
for (const m of [36, 43, 48, 55, 62, 69, 76, 84, 91]) {
  setup(single());
  const r = render(2.5, i => { if (i === 0) x.kv_note_on(0, m, 0.8, 2.0, 0); });
  const p = pitch(r.L, Math.round(0.6 * SR), Math.round(1.6 * SR), mtof(m));
  console.log(`midi ${m}`.padEnd(9), 'cents', p.cents.toFixed(1).padStart(6), 'periodic', p.per.toFixed(3), 'peak', r.pk.toFixed(3), 'rms', r.rms.toFixed(4), 'NaN', r.bad, 'cpu', (r.cpu * 100).toFixed(1) + '%');
}
// 2. PRESSURE at A4 and C3
console.log('-- bowed, PRESSURE (A4, C3)');
for (const m of [69, 48]) for (const pr of [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1]) {
  setup(single({ 1: pr }));
  const r = render(2.0, i => { if (i === 0) x.kv_note_on(0, m, 0.8, 1.8, 0); });
  const p = pitch(r.L, Math.round(0.6 * SR), Math.round(1.5 * SR), mtof(m));
  console.log(`midi ${m} press ${pr}`.padEnd(18), 'cents', p.cents.toFixed(1).padStart(6), 'periodic', p.per.toFixed(3), 'rms', r.rms.toFixed(4));
}
// 3. POSITION at A4
console.log('-- bowed, POSITION (A4)');
for (const ps of [0, 0.25, 0.5, 0.75, 1]) {
  setup(single({ 2: ps }));
  const r = render(2.0, i => { if (i === 0) x.kv_note_on(0, 69, 0.8, 1.8, 0); });
  const p = pitch(r.L, Math.round(0.6 * SR), Math.round(1.5 * SR), mtof(69));
  console.log(`pos ${ps}`.padEnd(10), 'cents', p.cents.toFixed(1).padStart(6), 'periodic', p.per.toFixed(3), 'rms', r.rms.toFixed(4));
}
// 4. pizz, piano, organ
for (const [name, ins] of [['PIZZ', 1], ['PIANO', 2], ['ORGAN', 3]]) {
  console.log('-- ' + name);
  for (const m of [36, 48, 60, 72, 84]) {
    setup(single({ 0: sel(ins, 4) }));
    const r = render(3.0, i => { if (i === 0) x.kv_note_on(0, m, 0.8, 1.5, 0); });
    const p = pitch(r.L, Math.round(0.15 * SR), Math.round(0.6 * SR), mtof(m));
    // the decay: the level 0.1 s and 1.0 s in
    const lv = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += r.L[i] * r.L[i]; return Math.sqrt(s / (b - a)); };
    const d = 20 * Math.log10(lv(SR, SR + 4410) / (lv(4410, 8820) + 1e-12) + 1e-12);
    console.log(`midi ${m}`.padEnd(9), 'cents', p.cents.toFixed(1).padStart(6), 'periodic', p.per.toFixed(3), 'peak', r.pk.toFixed(3), 'decay 0.1→1 s', d.toFixed(1) + 'dB', 'NaN', r.bad);
  }
}
// 5. the figures, a chord a bar for 4 bars (A minor-ish in C major: A, F, D, E), each instrument, 4 players on strings
console.log('-- figures');
const prog = [57, 53, 50, 52];
const bpm = 120, spb = SR * 60 / bpm / 4;
for (let ins = 0; ins < 4; ins++) for (let f = 0; f < 7; f++) {
  setup(kpOf({ 0: sel(ins, 4), 16: sel(f, 7), 6: sel(3, 4) }), bpm);
  let pos = 0;
  const r = render(8.2, i => {
    x.kv_set_pos && x.kv_set_pos(i / spb);
    const s = Math.floor(i / spb), pr = Math.floor((i - 128) / spb);
    if ((i === 0 || s !== pr) && s % 16 === 0) x.kv_note_on(0, prog[(s / 16) % 4], 0.8, 16 * spb / SR - 0.01, 0);
  });
  console.log(['QUARTET', 'PIZZ', 'PIANO', 'ORGAN'][ins].padEnd(8), ['HOLD', 'BROKEN', '3:2', 'ADDITIVE', 'OSCILL', 'CYCLE', 'ALBERTI'][f].padEnd(9), 'peak', r.pk.toFixed(3), 'rms', r.rms.toFixed(4), 'NaN', r.bad, 'cpu', (r.cpu * 100).toFixed(1) + '%');
}
