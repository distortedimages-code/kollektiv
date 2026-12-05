// 0.15.0 (0.16.0): GLASS's demos through web/kollektiv.wasm (the whole engine: the strip, the master), a progression in A minor
// (A F D E, a chord every two bars, one note each: the PROCESS makes the chords), one preset a file, and a trio
// (piano 3:2, slow bows, the cello's motor) in build/test/glass_*.wav.
//   node tools/demo_glass.mjs
import fs from 'fs';
import path from 'path';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const SR = 44100, BPM = 104, spb = SR * 60 / BPM / 4;
const { OWN_PRESETS } = await import(path.join(ROOT, 'web/src/defs.js'));
const { instance } = await WebAssembly.instantiate(fs.readFileSync(path.join(ROOT, 'web/kollektiv.wasm')), { wasi_snapshot_preview1: { fd_close: () => 0, fd_seek: () => 0, fd_write: () => 0 } });
const x = instance.exports;
const preset = name => OWN_PRESETS.GLASS.find(p => p.name === name).kp;
function wav(file, L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  const k = 0.89 / Math.max(pk, 1e-6);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(L[i] * k * 32767), 44 + i * 4); b.writeInt16LE(Math.round(R[i] * k * 32767), 46 + i * 4); }
  fs.writeFileSync(file, b);
  return pk;
}
// tracks: [{ kp, oct }]: each plays the progression's roots, an octave apart as asked
function render(tracks, bars = 8, tail = 2.5) {
  x.kv_init(SR, 0);
  x.kv_set_g(0, BPM);
  x.kv_set_scale(0b101010110101);
  tracks.forEach((tr, t) => { x.kv_set_machine(t, 15); tr.kp.forEach((v, i) => x.kv_set_kp(t, i, v)); if (tr.vol !== undefined) x.kv_set_st(t, 4, tr.vol); });
  const roots = [57, 53, 50, 52];                  // A F D E
  const N = Math.ceil((bars * 16 * spb + tail * SR) / 128) * 128, L = new Float32Array(N), R = new Float32Array(N);
  const t0 = performance.now();
  for (let i = 0; i < N; i += 128) {
    const s = Math.floor(i / spb), pr = Math.floor((i - 128) / spb);
    if ((i === 0 || s !== pr) && s % 32 === 0 && s < bars * 16)
      tracks.forEach((tr, t) => x.kv_note_on(t, roots[(s / 32) % 4] + 12 * (tr.oct || 0), 0.8, 32 * spb / SR - 0.02, 0));
    x.kv_process(128);
    L.set(new Float32Array(x.memory.buffer, x.kv_out_l(), 128), i); R.set(new Float32Array(x.memory.buffer, x.kv_out_r(), 128), i);
  }
  return { L, R, cpu: (performance.now() - t0) / 1000 / (N / SR) };
}
fs.mkdirSync(path.join(ROOT, 'build/test'), { recursive: true });
const out = [];
for (const [name, oct] of [['QUARTET', 0], ['CELLO MOTOR', -1], ['SLOW BOWS', 0], ['3 AGAINST 2', 0], ['ENSEMBLE', 0], ['PIZZICATI', 0],
                           ['FELT PIANO', 0], ['PIANO 3:2', 0], ['PIANO ROLLS', 0], ['COMBO ORGAN', 0], ['ORGAN CYCLES', 0]]) {
  const r = render([{ kp: preset(name), oct }]);
  const f = path.join(ROOT, 'build/test', 'glass_' + name.toLowerCase().replace(/\W+/g, '_') + '.wav');
  const pk = wav(f, r.L, r.R);
  console.log(name.padEnd(13), 'peak', pk.toFixed(3), 'cpu', (r.cpu * 100).toFixed(1) + '%');
  out.push(f);
}
// the trio: the felt piano in 3:2, slow bows above, the cello's motor below
const trio = render([{ kp: preset('PIANO 3:2'), oct: 0, vol: 0.75 }, { kp: preset('SLOW BOWS'), oct: 1, vol: 0.62 }, { kp: preset('CELLO MOTOR'), oct: -1, vol: 0.7 }], 8);
console.log('TRIO'.padEnd(13), 'peak', wav(path.join(ROOT, 'build/test', 'glass_trio.wav'), trio.L, trio.R).toFixed(3), 'cpu', (trio.cpu * 100).toFixed(1) + '%');
