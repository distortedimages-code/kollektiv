// 0.10.0: 909·OVR through web/kollektiv.wasm: each pad (peak, length), a beat clean and overvolted, CPU, WAVs.
import fs from 'fs';
import path from 'path';
import { load, render } from './render_test.mjs';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const SR = 44100, spb = SR * 60 / 128 / 4;
const x = await load();
function wav(file, L) {
  const n = L.length, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, b);
}
export const V909_DEFAULT = [0.45, 0.5, 0.5, 0.5, 0.15, 0.1, 0.35, 0.8,  0.5, 0.5, 0.6, 0.45, 0.2, 0.15, 0.3, 0.7,
  0.5, 0.5, 0.5, 0.5, 0.4, 0.1, 0.3, 0.7,  0.3, 0.5, 0.5, 0.5, 0.35, 0.6, 0.6, 0.6,  0.5, 0.5, 0.5, 0.5, 0.5, 0.6, 0.35, 0.7,
  0.45, 0.15, 0.1, 0.6, 0.5, 0.4, 0.4, 0.75];
const NAMES = ['KICK', 'SNARE', 'CLAP', 'RIM', 'CL HAT', 'OP HAT', 'RIDE', 'CRASH', 'LOW TOM', 'MID TOM', 'HI TOM', 'KICK LONG', 'SNARE TIGHT', 'PEDAL', 'BELL', 'ZAP'];
function setup(kp) {
  x.kv_init(SR, 0);
  x.kv_set_g(15, 0); x.kv_set_g(27, 0); x.kv_set_g(26, 0);     // (the master's comp, limiter, clip off: the machine alone)
  x.kv_set_machine(0, 11);
  kp.forEach((v, i) => x.kv_set_kp(0, i, v));
  x.kv_set_st(0, 4, 0.8);
  x.kv_transport(1);
}
for (let p = 0; p < 16; p++) {
  setup(V909_DEFAULT);
  const r = render(x, 1.5, i => { if (i === 0) x.kv_note_on(0, 36 + p, 0.85, 0.1, 0); });
  let last = 0; for (let i = 0; i < r.L.length; i++) if (Math.abs(r.L[i]) > 0.001) last = i;
  console.log(NAMES[p].padEnd(12), 'peak', r.pk.toFixed(3), 'length', (last / SR).toFixed(2) + 's', 'NaN', r.bad);
}
const beat = { 0: [0, 4], 4: [4, 1], 8: [0, 4], 10: [5], 12: [4, 1, 2], 14: [4], 6: [4], 2: [4] };
function beatRender(name, kp, sec = 4) {
  setup(kp);
  const r = render(x, sec, i => {
    const s = Math.floor(i / spb), prev = Math.floor((i - 128) / spb);
    if (i === 0 || s !== prev) for (const p of (beat[s % 16] || [])) x.kv_note_on(0, 36 + p, s % 8 === 0 ? 1 : 0.75, 0.1, 0);
  });
  console.log(name.padEnd(12), 'peak', r.pk.toFixed(3), 'rms', r.rms.toFixed(4), 'NaN', r.bad, 'cpu', (r.cpu * 100).toFixed(1) + '%');
  wav(path.join(ROOT, 'build/test', 'V909_' + name + '.wav'), r.L);
}
beatRender('CLEAN', V909_DEFAULT.map((v, i) => i === 40 ? 0 : i === 41 || i === 42 ? 0 : v));
beatRender('OVERVOLT', V909_DEFAULT);
beatRender('MELTDOWN', V909_DEFAULT.map((v, i) => i === 40 ? 0.95 : i === 41 ? 0.7 : i === 42 ? 0.6 : i === 46 ? 0.8 : v));
