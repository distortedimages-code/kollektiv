// 0.2.0: renders the new machines (SY·RAW, the HEX kit, JUNO) through web/kollektiv.wasm: levels, NaNs, CPU, WAVs.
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
const P = { TUNE: 1, DEC: 2, A: 3, B: 4, C: 5, D: 6, E: 7, F: 8, FTYP: 9, FREQ: 10, RES: 11, FENV: 12, FDEC: 13, VOL: 17 };
function setIp(o) { for (const [k, v] of Object.entries(o)) x.kv_set_ip(0, P[k], v); }
const tests = [
  { name: 'SYRAW_ACID', m: 6, ip: { TUNE: .75, DEC: .35, A: 0, B: .1, C: 0, D: 0, E: 0, F: .3, FREQ: .3, RES: .78, FENV: .82, FDEC: .3, VOL: .8 }, notes: [36, 36, 48, 36, 39, 36, 43, 46], len: 1 },
  { name: 'SYRAW_PAD', m: 6, ip: { TUNE: .75, DEC: .9, A: 0, B: .55, C: 0, D: .6, E: .2, F: .3, FREQ: .55, RES: .2, FENV: .5, VOL: .8 }, notes: [48, 51, 55, 58], len: 6 },
  { name: 'HEXBD', m: 7, ip: { DEC: .55, A: .45, B: .72, C: .4, D: .45, E: .6, F: .25, VOL: .8 }, notes: [60, 60, 60, 60], len: 1, drum: true },
  { name: 'HEXSD', m: 8, ip: { DEC: .4, A: .7, B: .62, C: .62, D: .5, E: .55, F: .35, VOL: .8 }, notes: [60, 60, 60, 60], len: 1, drum: true },
  { name: 'HEXTM', m: 9, ip: { DEC: .5, A: .5, B: .78, C: .45, D: .4, E: .65, F: 0.5, VOL: .8 }, notes: [60, 62, 64, 67, 69, 72], len: 1, drum: true },
  { name: 'JUNO_PAD', m: 10, kp: [0.5, 1, 1, 0.6, 1, 0.3, 0, 0, 0.55, 0.15, 0.6, 0, 0.3, 0.375, 0, 0.375, 0.45, 0.6, 0.7, 0.55, 0.3, 0.4, 0.5], chord: [57, 60, 64, 67], len: 24 },
  { name: 'JUNO_BASS', m: 10, kp: [0.2, 0, 1, 0, 0, 0.8, 0, 0, 0.3, 0.45, 0.75, 0, 0.5, 0.125, 0, 0, 0, 0.35, 0.2, 0.3, 0.3, 0, 0.3], notes: [33, 33, 45, 33, 36, 33, 40, 43], len: 1 },
  { name: 'JUNO_LEAD_II', m: 10, kp: [0.5, 1, 0, 0, 0, 0, 0, 0.4, 0.5, 0.6, 0.4, 0, 0.5, 0.375, 0, 0.625, 0.1, 0.5, 0.8, 0.4, 0.3, 0.5, 0.5], notes: [69, 72, 74, 76], len: 3 },
];
for (const T of tests) {
  x.kv_init(SR, 0);
  x.kv_set_machine(0, T.m);
  x.kv_set_scale(0b101010110101 | 0);
  if (T.ip) setIp(T.ip);
  if (T.kp) T.kp.forEach((v, i) => x.kv_set_kp(0, i, v));
  x.kv_transport(1);
  let maxActive = 0;
  const r = render(x, 4.5, i => {
    const s = Math.floor(i / spb), prev = Math.floor((i - 128) / spb);
    if (i === 0 || s !== prev) {
      if (T.chord) { if (s % 16 === 0 && s < 32) for (const n of T.chord) x.kv_note_on(0, n, 0.8, T.len * spb / SR, 0); }
      else if (s % 2 === 0 && s < 32) x.kv_note_on(0, T.notes[(s / 2) % T.notes.length], 0.9, T.len * spb / SR, 0);
    }
    const info = new Float32Array(x.memory.buffer, x.kv_track_info(0), 16);
    if (T.m === 10) maxActive = Math.max(maxActive, info[4]);
  });
  console.log(T.name.padEnd(13), 'peak', r.pk.toFixed(3), 'rms', r.rms.toFixed(4), 'NaN', r.bad, 'cpu', (r.cpu * 100).toFixed(1) + '%', T.m === 10 ? 'voices ' + maxActive : '');
  wav(path.join(ROOT, 'build/test', T.name + '.wav'), r.L, r.R);
}
