// 0.11.0: WEST on macros through web/kollektiv.wasm: a few settings of its eight macros (levels, NaNs, CPU, WAVs)
import fs from 'fs';
import path from 'path';
import { load, render } from './render_test.mjs';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const SR = 44100, spb = SR * 60 / 110 / 4;
const x = await load();
function wav(file, L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4); }
  fs.writeFileSync(file, b);
}
//                FOLD RING RATIO BODY BOUNCE STAGES CHAOS SPACE  TUNE SYMM WAVE FOLDER MODW GLIDE LAYER DRONE
const BASE =     [0.35, 0.3, 0.1, 0.3, 0, 0, 0.1, 0.25,  0.5, 0.5, 0.17, 0.25, 0.83, 0, 0, 0];
const T = {
  PLUCK: {}, BONGO: { 0: 0.2, 1: 0.55, 2: 0.25, 3: 0.12 }, BALL: { 4: 0.75, 0: 0.5, 7: 0.4 }, BELLS: { 2: 0.85, 1: 0.7, 3: 0.5, 7: 0.6 },
  STAGES: { 5: 0.8, 4: 0.3, 6: 0.3 }, CHAOS: { 6: 0.95, 4: 0.5, 1: 0.6, 7: 0.7 }, BLOOM: { 3: 0.95, 0: 0.6, 7: 0.85 },
};
for (const [name, o] of Object.entries(T)) {
  x.kv_init(SR, 0);
  x.kv_set_g(15, 0); x.kv_set_g(27, 0);
  x.kv_set_scale(0b101010110101);
  x.kv_set_machine(0, 12);
  const kp = BASE.slice(); for (const [k, v] of Object.entries(o)) kp[+k] = v;
  kp.forEach((v, i) => x.kv_set_kp(0, i, v));
  x.kv_transport(1);
  const notes = [48, 55, 51, 58, 53, 48, 60, 55];
  const r = render(x, 5, i => {
    x.kv_set_pos(i / spb);
    const s = Math.floor(i / spb), prev = Math.floor((i - 128) / spb);
    if ((i === 0 || s !== prev) && s % 4 === 0) x.kv_note_on(0, notes[(s / 4) % 8], 0.85, spb / SR, 0);
  });
  console.log(name.padEnd(8), 'peak', r.pk.toFixed(3), 'rms', r.rms.toFixed(4), 'NaN', r.bad, 'cpu', (r.cpu * 100).toFixed(1) + '%');
  wav(path.join(ROOT, 'build/test', 'WEST_' + name + '.wav'), r.L, r.R);
}
