// 0.13.0: the SDS·8's FM and VOLT pages through web/kollektiv.wasm: at rest the same as 0.12.0 (against an older
// wasm, if given), each new knob alone (level, change, NaN), each preset (pads, a beat, CPU), WAVs in build/test.
//   node tools/render_sds.mjs [old.wasm]
import fs from 'fs';
import path from 'path';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const SR = 44100, spb = SR * 60 / 110 / 4, M = 14;
const { OWN_PRESETS, SDS_DEFAULT } = await import(path.join(ROOT, 'web/src/defs.js'));
async function load(file) {
  const { instance } = await WebAssembly.instantiate(fs.readFileSync(file), { wasi_snapshot_preview1: { fd_close: () => 0, fd_seek: () => 0, fd_write: () => 0 } });
  return instance.exports;
}
function render(x, sec, ev) {
  const N = Math.round(sec * SR), L = new Float32Array(N), R = new Float32Array(N);
  const t0 = performance.now();
  for (let i = 0; i < N; i += 128) { ev && ev(i); const n = Math.min(128, N - i); x.kv_process(n);
    L.set(new Float32Array(x.memory.buffer, x.kv_out_l(), n), i); R.set(new Float32Array(x.memory.buffer, x.kv_out_r(), n), i); }
  let pk = 0, ss = 0, bad = 0;
  for (let i = 0; i < N; i++) { const a = Math.abs(L[i]); if (!(a < 1e9)) bad++; pk = Math.max(pk, a); ss += L[i] * L[i]; }
  return { L, R, pk, rms: Math.sqrt(ss / N), bad, cpu: (performance.now() - t0) / 1000 / sec };
}
function wav(file, L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4); }
  fs.writeFileSync(file, b);
}
function setup(x, kp) {
  x.kv_init(SR, 0);
  x.kv_set_g(15, 0); x.kv_set_g(27, 0); x.kv_set_g(26, 0);
  x.kv_set_scale(0b101010110101);
  x.kv_set_machine(0, M);
  kp.forEach((v, i) => x.kv_set_kp(0, i, v));
  x.kv_transport(1);
}
const beat = { 0: [0], 2: [7], 4: [1], 6: [7], 8: [0], 10: [0], 11: [7], 12: [1], 13: [10], 14: [12], 15: [14] };
const play = (x, kp, sec = 4.4) => { setup(x, kp); return render(x, sec, i => {
  const s = Math.floor(i / spb), prev = Math.floor((i - 128) / spb);
  if (i === 0 || s !== prev) for (const p of (beat[s % 16] || [])) x.kv_note_on(0, 36 + p, s % 8 === 0 ? 1 : 0.75, 0.1, 0);
}); };
const x = await load(path.join(ROOT, 'web/kollektiv.wasm'));
fs.mkdirSync(path.join(ROOT, 'build/test'), { recursive: true });
// at rest: the same as 0.12.0
const rest = play(x, SDS_DEFAULT);
if (process.argv[2]) {
  const o = await load(process.argv[2]);
  const old = play(o, SDS_DEFAULT.slice(0, 32));
  let d = 0; for (let i = 0; i < rest.L.length; i++) d = Math.max(d, Math.abs(rest.L[i] - old.L[i]));
  console.log('at rest against 0.12.0: largest difference', d.toExponential(2));
}
console.log('rest'.padEnd(14), 'peak', rest.pk.toFixed(3), 'rms', rest.rms.toFixed(4), 'cpu', (rest.cpu * 100).toFixed(1) + '%');
// each new knob alone, at 0.75 (with a little FM under the ones that move it)
const NAMES = ['KICK FM', 'SNARE FM', 'TOMS FM', 'RATIO', 'FM DECAY', 'SELF FM', 'NOISE FM', 'FILTER FM', 'VOLTAGE', 'FB FM', 'FB AM', 'NOISE INJ', 'BENT', 'ACCENT', 'PUNCH', 'SATURATE'];
for (let q = 32; q < 48; q++) {
  const kp = SDS_DEFAULT.slice(); kp[q] = 0.75;
  if (q === 35 || q === 36 || q === 39) { kp[32] = kp[33] = kp[34] = 0.4; }
  const base = SDS_DEFAULT.slice(); if (q === 35 || q === 36 || q === 39) { base[32] = base[33] = base[34] = 0.4; }
  const r = play(x, kp), b = q === 35 || q === 36 || q === 39 ? play(x, base) : rest;
  let d = 0; for (let i = 0; i < r.L.length; i++) d += (r.L[i] - b.L[i]) ** 2;
  console.log(NAMES[q - 32].padEnd(14), 'peak', r.pk.toFixed(3), 'rms', r.rms.toFixed(4), 'change', Math.sqrt(d / r.L.length).toFixed(4), 'NaN', r.bad, 'cpu', (r.cpu * 100).toFixed(1) + '%');
}
// the presets: every pad, a beat
for (const P of OWN_PRESETS['SDS·8']) {
  let worst = 0, nan = 0;
  for (let p = 0; p < 16; p++) { setup(x, P.kp); const r = render(x, 1.5, i => { if (i === 0) x.kv_note_on(0, 36 + p, 0.85, 0.1, 0); }); worst = Math.max(worst, r.pk); nan += r.bad; }
  const r = play(x, P.kp);
  console.log(P.name.padEnd(14), 'pads peak', worst.toFixed(3), 'beat peak', r.pk.toFixed(3), 'rms', r.rms.toFixed(4), 'NaN', nan + r.bad, 'cpu', (r.cpu * 100).toFixed(1) + '%');
  wav(path.join(ROOT, 'build/test', 'SDS_' + P.name.replace(/\W+/g, '_') + '.wav'), r.L, r.R);
}
